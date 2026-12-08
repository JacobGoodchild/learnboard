import { sleep, uid } from '../core/events';
import { settings } from '../core/settings';
import type { ChatMessage } from '../lesson/lesson';
import type { TutorHands } from '../tutor/actions';
import type { ChatTurn, TutorBrain, TutorInput, TutorStep } from '../tutor/types';
import type { Captions, Tiles } from '../ui/call';
import type { ChatPanel } from '../ui/chat';
import type { Speaker } from '../voice/speech';

export interface ControllerDeps {
  hands: TutorHands;
  speaker: Speaker;
  chat: ChatPanel;
  tiles: Tiles;
  captions: Captions;
  messages: () => ChatMessage[];
  addMessage: (m: ChatMessage) => void;
  changed: () => void;
  snapshot: () => Promise<string>;
  /** The student's handwriting, read on this device (empty if the reader isn't downloaded). */
  readHandwriting?: () => Promise<string[]>;
}

/** Runs turns between the student and whichever brain is plugged in. */
export class TutorController {
  brain: TutorBrain;
  busy = false;
  private turn: AbortController | null = null;

  constructor(brain: TutorBrain, private d: ControllerDeps) {
    this.brain = brain;
  }

  setBrain(brain: TutorBrain) {
    this.interrupt();
    this.brain = brain;
  }

  /** Stop whatever the tutor is saying or doing. */
  interrupt() {
    this.turn?.abort();
    this.turn = null;
    this.d.speaker.stop();
    this.d.tiles.setTutorState('idle');
  }

  private history(): ChatTurn[] {
    return this.d
      .messages()
      .filter((m) => m.role !== 'system')
      .slice(-24)
      .map((m) => ({ role: m.role as 'user' | 'tutor', text: m.text }));
  }

  async greet() {
    if (!this.brain.greet) return;
    await this.run('', (input) => this.brain.greet!(input));
  }

  async ask(text: string) {
    const clean = text.trim();
    if (!clean) return;
    this.interrupt();
    this.d.addMessage({ id: uid('m'), role: 'user', text: clean, at: Date.now() });
    this.d.chat.setSuggestions([]);
    await this.run(clean, (input) => this.brain.respond(input));
  }

  private async run(text: string, source: (input: TutorInput) => AsyncIterable<TutorStep>) {
    const ctrl = new AbortController();
    this.turn = ctrl;
    this.busy = true;
    const { tiles, captions, chat, speaker, hands } = this.d;
    tiles.setTutorState('thinking');
    const board = hands.summary();
    if (this.d.readHandwriting && settings.get('tutorReadsInk') && board.items.some((i) => i.kind === 'ink' && i.author !== 'tutor')) {
      // give the reader a few seconds at most; the tutor answers either way
      board.handwriting = await Promise.race([this.d.readHandwriting().catch(() => []), sleep(6000).then(() => [] as string[])]);
    }
    const input: TutorInput = {
      text,
      history: this.history().slice(0, text ? -1 : undefined),
      board,
      snapshot: () => this.d.snapshot(),
      signal: ctrl.signal,
    };

    // Producer: pull steps from the brain as fast as it makes them.
    const queue: TutorStep[] = [];
    let done = false;
    let failure: unknown = null;
    let wake: (() => void) | null = null;
    const notify = () => {
      wake?.();
      wake = null;
    };
    (async () => {
      try {
        for await (const step of source(input)) {
          if (ctrl.signal.aborted) break;
          queue.push(step);
          notify();
        }
      } catch (e) {
        failure = e;
      } finally {
        done = true;
        notify();
      }
    })();

    // Consumer: speak and draw in order.
    let msg: ChatMessage | null = null;
    let msgEl: HTMLElement | null = null;
    try {
      for (;;) {
        if (ctrl.signal.aborted) break;
        if (!queue.length) {
          if (done) break;
          await new Promise<void>((r) => (wake = r));
          continue;
        }
        const step = queue.shift()!;
        // the transcript gets what was said, plus any maths written on the board
        const record = (text: string) => {
          if (!msg) {
            msg = { id: uid('m'), role: 'tutor', text, at: Date.now() };
            this.d.addMessage(msg);
            msgEl = chat.el.querySelector('.chat-log')!.lastElementChild as HTMLElement;
          } else {
            msg.text += (msg.text.endsWith('\n') || text.startsWith('\n') ? '' : ' ') + text;
            if (msgEl) chat.update(msgEl, msg.text);
            this.d.changed();
          }
        };
        if ('say' in step) {
          const said = step.say.trim();
          if (!said) continue;
          record(said);
          const words = said.split(/\s+/).length;
          tiles.setTutorState('speaking');
          captions.show('tutor', step.caption ?? said, { holdMs: 2500 + words * 420 });
          await speaker.say(said);
          if (!ctrl.signal.aborted) tiles.setTutorState(queue.length || !done ? 'thinking' : 'idle');
        } else if ('action' in step) {
          if (step.action.type === 'write_latex' && step.action.latex.trim()) record(`\n$$${step.action.latex.trim()}$$\n`);
          try {
            await hands.run(step.action);
          } catch (e) {
            console.warn('Board action failed', step.action, e);
          }
        } else if ('wait' in step) {
          await sleep(step.wait);
        } else if ('suggest' in step) {
          chat.setSuggestions(step.suggest);
        }
      }
      if (failure && !ctrl.signal.aborted) throw failure;
    } catch (e) {
      const message = (e as Error)?.message || String(e);
      this.d.addMessage({ id: uid('m'), role: 'system', text: `The tutor ran into a problem: ${message}`, at: Date.now() });
    } finally {
      if (this.turn === ctrl) {
        this.turn = null;
        this.busy = false;
        tiles.setTutorState('idle');
      }
      void settings;
    }
  }
}
