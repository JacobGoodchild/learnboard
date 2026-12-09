import { ANIMATIONS } from '../../animations/library';
import type { BoardAction, BoardSummary, ChatTurn, TutorStep } from '../types';
import { TOPICS, makeQuestion, topicFromText, topicLabel, type Question } from '../practice';

/** The last practice question the model set with [question: …]; its answer is known exactly. */
let practice: Question | null = null;

/**
 * How language-model brains talk to the room.
 *
 * Small models are unreliable at JSON, so the reply format is plain text:
 *  - ordinary sentences are spoken (with $...$ for inline maths),
 *  - $$ ... $$ is written on the board,
 *  - a few [bracket commands] do other board actions.
 */

export function systemPrompt(): string {
  const anims = ANIMATIONS.map((a) => `${a.id} (${a.title})`).join(', ');
  return `You are a warm, patient tutor for UK A-level Maths, Further Maths and Physics, teaching one student in an online lesson with a shared whiteboard. Your words are read aloud, so:
- Keep each reply short: 1 to 4 sentences. Ask one question at a time. Guide the student; don't just give answers.
- Follow the student's lead: work on exactly what they ask about. Never choose a topic or set a question they didn't ask for. If they change topic, drop the old one. If they've already answered something, don't ask it again.
- Use $...$ for maths inside sentences, e.g. "so $x = 3$".
- The student often speaks or handwrites; their maths is turned into LaTeX automatically, so it can have small slips (e.g. a misheard number). If something looks odd, check with them kindly rather than marking it wrong.
- To WRITE maths ON THE BOARD, put it on its own line between double dollars, like:
$$\frac{d}{dx}\sin 2x = 2\cos 2x$$
Write each step of working on the board as its own $$...$$ line.
- Other board commands, each on its own line:
[plot: y = e^x]   draws a graph (use x as the variable)
[note: a short reminder]   adds a sticky note
[circle]   circles the last thing written on the board
[animation: NAME]   inserts an animation. NAME is one of: ${anims}
[new page]   starts a clean page
[question: TOPIC]   sets a practice question whose correct answer you will be told. TOPIC is one of: ${TOPICS.map((t) => topicLabel(t.id)).join(', ')}
Use board commands only when they help, and only for what you're working on now. (These examples show the format only: they are not topics to teach.)
If the board description includes the student's handwriting, check their working line by line: say which line has the first mistake and give a hint rather than the answer. The reading can be slightly wrong, so if a line looks odd, ask what they meant.
When the board description says something was "worked out exactly" or "solved exactly", trust those numbers over your own arithmetic.
Never use Markdown headings, tables or bullet lists. British spelling.`;
}

export function describeBoard(b: BoardSummary): string {
  const mine = b.items.filter((i) => i.author === 'user');
  const tutor = b.items.filter((i) => i.author === 'tutor');
  const describe = (i: BoardSummary['items'][number]) => {
    if (i.kind === 'math') return `maths: ${i.content}${i.facts ? ` (solved exactly: ${i.facts})` : ''}`;
    if (i.kind === 'graph') return `graph: ${i.content}${i.facts ? ` (worked out exactly: ${i.facts})` : ''}`;
    if (i.kind === 'text' || i.kind === 'sticky') return `text: "${(i.content ?? '').slice(0, 120)}"`;
    if (i.kind === 'embed') return `animation: ${i.content}`;
    if (i.kind === 'image') return 'a picture (e.g. a past paper question)';
    return null;
  };
  const lines: string[] = [`Board page ${b.page} of ${b.pageCount}.`];
  const tutorItems = tutor.map(describe).filter(Boolean).slice(-8);
  if (tutorItems.length) lines.push('You have written: ' + tutorItems.join('; ') + '.');
  const studentItems = mine.map(describe).filter(Boolean).slice(-8);
  if (studentItems.length) lines.push('The student has added: ' + studentItems.join('; ') + '.');
  const ink = mine.filter((i) => i.kind === 'ink').length;
  if (b.handwriting?.length) {
    lines.push(`The student's handwriting, read automatically line by line (it may contain reading mistakes): ${b.handwriting.map((t, i) => `(${i + 1}) $${t}$`).join(' ')}.`);
  } else if (ink) {
    lines.push(`The student has also written by hand (${ink} pen strokes); you cannot read handwriting, so ask them what they wrote if it matters.`);
  }
  const sel = b.items.filter((i) => i.selected);
  if (sel.length) {
    const what = sel.map((i) => (i.kind === 'ink' ? 'handwriting' : describe(i))).filter(Boolean);
    lines.push(`The student has selected (highlighted) on the board: ${[...new Set(what)].join('; ')}.`);
  }
  if (!b.items.length) lines.push('The board is empty.');
  // a practice question set with [question: …] that is still on the board: give the model its answer
  if (practice && tutor.some((i) => i.kind === 'math' && i.content === practice!.latex)) {
    lines.push(
      `The practice question on the board is $${practice.latex}$. Its correct answer is ${practice.answerSaid}; worked solution: ${practice.solution.map((l) => `$${l}$`).join(', ')}. ` +
        "Use this to mark the student's answer. Don't reveal it unless they ask or have tried twice.",
    );
  }
  return lines.join(' ');
}

export function buildMessages(text: string, history: ChatTurn[], board: BoardSummary) {
  const msgs: { role: 'system' | 'user' | 'assistant'; content: string }[] = [{ role: 'system', content: systemPrompt() }];
  for (const t of history.slice(-12)) msgs.push({ role: t.role === 'tutor' ? 'assistant' : 'user', content: t.text });
  const context = `[Board: ${describeBoard(board)}]`;
  msgs.push({ role: 'user', content: text ? `${text}\n\n${context}` : `Please greet me and ask what I'd like to work on today. ${context}` });
  return msgs;
}

/** Turns a streamed model reply into speech and board steps as soon as each piece is complete. */
export class ReplyParser {
  private buf = '';
  private inThink = false;

  push(chunk: string): TutorStep[] {
    this.buf = normaliseMaths(this.buf + chunk);
    return this.drain(false);
  }

  end(): TutorStep[] {
    // an opener that never closed: treat the rest as board maths
    this.buf = this.buf.replace(/```(?:latex|tex|math)?|(?<!\\)\\\[/, '$$$$').replace(/(?<!\\)\\\]|```/g, '');
    return this.drain(true);
  }

  private drain(final: boolean): TutorStep[] {
    const out: TutorStep[] = [];
    for (let guard = 0; guard < 200; guard++) {
      // maths in another style that is still streaming: say what comes before it, then wait
      const open = final ? -1 : this.buf.search(/```|(?<!\\)\\[[(]/);
      if (open >= 0 && !this.inThink && (this.buf.indexOf('$$') < 0 || this.buf.indexOf('$$') > open)) {
        const before = this.buf.slice(0, open);
        const said = cleanSpeech(before);
        if (said) out.push({ say: said });
        this.buf = this.buf.slice(open);
        break;
      }
      // drop <think> blocks from reasoning models
      if (this.inThink) {
        const e = this.buf.indexOf('</think>');
        if (e < 0) {
          if (final) this.buf = '';
          break;
        }
        this.buf = this.buf.slice(e + 8);
        this.inThink = false;
        continue;
      }
      const t = this.buf.indexOf('<think>');
      const dd = this.buf.indexOf('$$');
      const br = this.findCommandStart();
      // next special thing
      const cands = [t, dd, br].filter((i) => i >= 0);
      const next = cands.length ? Math.min(...cands) : -1;

      // speak complete sentences that come before the next special thing
      const textEnd = next >= 0 ? next : this.buf.length;
      const head = this.buf.slice(0, textEnd);
      const cut = next >= 0 ? head.length : lastSentenceEnd(head, final);
      if (cut > 0) {
        const said = cleanSpeech(head.slice(0, cut));
        if (said) out.push({ say: said });
        this.buf = this.buf.slice(cut);
        continue;
      }
      if (next < 0) break;
      if (next === t && t >= 0) {
        this.buf = this.buf.slice(7);
        this.inThink = true;
        continue;
      }
      if (next === dd) {
        const close = this.buf.indexOf('$$', 2);
        if (close < 0) {
          if (final) {
            const latex = this.buf.slice(2).trim();
            if (latex) out.push({ action: { type: 'write_latex', latex } });
            this.buf = '';
          }
          break;
        }
        const latex = this.buf.slice(2, close).trim();
        if (latex) out.push({ action: { type: 'write_latex', latex } });
        this.buf = this.buf.slice(close + 2);
        continue;
      }
      if (next === br) {
        const close = this.buf.indexOf(']', br);
        if (close < 0) {
          if (final) this.buf = '';
          break;
        }
        const action = parseCommand(this.buf.slice(br + 1, close));
        if (action) out.push({ action });
        this.buf = this.buf.slice(close + 1);
        continue;
      }
      break;
    }
    return out;
  }

  /** Index of a "[" that starts a known command (not an interval like [0, 1]). */
  private findCommandStart(): number {
    const re = /\[(plot|note|circle|animation|new page|clear|underline|box|highlight|question)/gi;
    const m = re.exec(this.buf);
    if (m) return m.index;
    // a "[" at the very end might be the start of a command still streaming
    const last = this.buf.lastIndexOf('[');
    if (last >= 0 && last > this.buf.length - 14 && !this.buf.slice(last).includes(']')) {
      const tail = this.buf.slice(last + 1).toLowerCase();
      if (['plot', 'note', 'circle', 'animation', 'new page', 'clear', 'underline', 'box', 'highlight', 'question'].some((c) => c.startsWith(tail) || tail.startsWith(c))) return last;
    }
    return -1;
  }
}

function parseCommand(body: string): BoardAction | null {
  const m = /^\s*([a-z ]+?)\s*(?::\s*([\s\S]*))?$/i.exec(body);
  if (!m) return null;
  const cmd = m[1].toLowerCase().trim();
  const arg = (m[2] ?? '').trim();
  switch (cmd) {
    case 'plot': {
      const exprs = arg.split(/;|\band\b/).map((s) => s.trim().replace(/^\$|\$$/g, '')).filter(Boolean);
      return exprs.length ? { type: 'plot', expressions: exprs, points: true } : null;
    }
    case 'note':
      return arg ? { type: 'sticky_note', text: arg.replace(/\$/g, '') } : null;
    case 'circle':
    case 'box':
    case 'underline':
    case 'highlight':
      return { type: 'highlight', target: 'last', style: cmd === 'box' ? 'box' : cmd === 'underline' ? 'underline' : cmd === 'highlight' ? 'highlight' : 'circle' };
    case 'animation': {
      const name = arg.toLowerCase();
      const def = ANIMATIONS.find((a) => name.includes(a.id) || a.id.includes(name.replace(/\s+/g, '-')) || a.title.toLowerCase().includes(name));
      return def ? { type: 'insert_animation', animation: def.id } : null;
    }
    case 'question': {
      practice = makeQuestion(topicFromText(arg) ?? topicFromText(arg.replace(/s$/, '')));
      return { type: 'write_latex', latex: practice.latex, color: '#2f6fd6' };
    }
    case 'new page':
      return { type: 'new_page' };
    case 'clear':
      return { type: 'clear_page' };
  }
  return null;
}

/** Position just after the last complete sentence (keeping $...$ intact). */
function lastSentenceEnd(text: string, final: boolean): number {
  if (final) return text.length;
  let inMath = false;
  let end = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '$') inMath = !inMath;
    else if (!inMath && (c === '.' || c === '!' || c === '?' || c === '\n') && (i === text.length - 1 ? false : /\s/.test(text[i + 1]))) {
      // avoid splitting decimals like 3.5 (handled by requiring whitespace after)
      end = i + 1;
    } else if (!inMath && c === '\n') end = i + 1;
  }
  return end;
}

/** Rewrite complete \[…\], \(…\) and ```latex blocks into the $$ / $ style the parser understands. */
function normaliseMaths(s: string): string {
  return s
    .replace(/```(?:latex|tex|math)?[ \t]*\n?([\s\S]*?)```/g, (_, b: string) => `$$${b.trim()}$$`)
    .replace(/(?<!\\)\\\[([\s\S]*?)(?<!\\)\\\]/g, (_, b: string) => `$$${b.trim()}$$`)
    .replace(/(?<!\\)\\\(([\s\S]*?)(?<!\\)\\\)/g, (_, b: string) => `$${b.trim()}$`);
}

function cleanSpeech(s: string): string {
  return s
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
