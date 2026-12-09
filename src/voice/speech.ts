import { Emitter } from '../core/events';
import { settings } from '../core/settings';
import { speakable } from './mathSpeech';

/* ================================================================== */
/* Text to speech                                                      */
/* ================================================================== */

export interface SpeakEngine {
  speak(text: string, opts: { rate: number; signal: AbortSignal; onStart: () => void }): Promise<void>;
  cancel(): void;
}

/**
 * Safari on iPad and iPhone only lets a page talk after the user has tapped something. Speaking a
 * silent, empty phrase on the first tap or key press unlocks it for the rest of the lesson.
 */
function unlockOnFirstGesture() {
  if (typeof window === 'undefined' || typeof speechSynthesis === 'undefined') return;
  const unlock = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    if (speechSynthesis.speaking || speechSynthesis.pending) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

unlockOnFirstGesture();

/** Desktop Chrome cuts off long speech after about 15 s unless nudged; elsewhere the nudge does harm
 * (on Android, pausing cancels the speech). */
const needsKeepAlive =
  typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent) && !/Android|Mobile|Edg\//.test(navigator.userAgent);

/** The browser's built-in voices (free, no download). */
export class BrowserVoice implements SpeakEngine {
  static supported = typeof speechSynthesis !== 'undefined';

  static voices(): SpeechSynthesisVoice[] {
    if (!BrowserVoice.supported) return [];
    return speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
  }

  /** Choose a natural-sounding English voice when the user hasn't picked one. */
  static bestVoice(): SpeechSynthesisVoice | undefined {
    const voices = BrowserVoice.voices();
    const wanted = settings.get('ttsVoice');
    const chosen = voices.find((v) => v.name === wanted);
    if (chosen) return chosen;
    const score = (v: SpeechSynthesisVoice) =>
      (/natural|neural|online/i.test(v.name) ? 8 : 0) +
      (/en-GB/i.test(v.lang) ? 4 : /en-US/i.test(v.lang) ? 2 : 0) +
      (/google|microsoft|samantha|daniel|serena|libby|sonia|ryan/i.test(v.name) ? 3 : 0) +
      (v.localService ? 0 : 1);
    return [...voices].sort((a, b) => score(b) - score(a))[0];
  }

  speak(text: string, opts: { rate: number; signal: AbortSignal; onStart: () => void }) {
    return new Promise<void>((resolve) => {
      if (!BrowserVoice.supported) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      const v = BrowserVoice.bestVoice();
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      } else u.lang = 'en-GB';
      u.rate = opts.rate;
      u.pitch = 1;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearInterval(keepAlive);
        clearTimeout(fallback);
        resolve();
      };
      u.onstart = () => opts.onStart();
      u.onend = finish;
      u.onerror = finish;
      opts.signal.addEventListener('abort', () => {
        speechSynthesis.cancel();
        finish();
      });
      const keepAlive = setInterval(() => {
        if (needsKeepAlive && speechSynthesis.speaking && !speechSynthesis.paused) {
          speechSynthesis.pause();
          speechSynthesis.resume();
        }
      }, 10000);
      // Never hang the lesson if the engine silently fails.
      const fallback = setTimeout(finish, 4000 + text.length * 120 / opts.rate);
      speechSynthesis.speak(u);
    });
  }

  cancel() {
    if (BrowserVoice.supported) speechSynthesis.cancel();
  }
}

/** A silent engine used when speech is off: it just waits roughly as long as reading takes. */
class SilentVoice implements SpeakEngine {
  speak(text: string, opts: { rate: number; signal: AbortSignal; onStart: () => void }) {
    opts.onStart();
    const ms = Math.min(9000, 900 + text.split(/\s+/).length * 260) / opts.rate;
    return new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms);
      opts.signal.addEventListener('abort', () => {
        clearTimeout(t);
        resolve();
      });
    });
  }
  cancel() {}
}

export class Speaker extends Emitter<{
  start: string; end: void }> {
  static toldNoVoices = false;
  private engine: SpeakEngine = new BrowserVoice();
  private silent = new SilentVoice();
  private ctrl: AbortController | null = null;
  speaking = false;
  /** Optional: a better engine (e.g. Kokoro) can be plugged in. */
  setEngine(engine: SpeakEngine | null) {
    this.engine = engine ?? new BrowserVoice();
  }

  /** Speak text (maths is read out). Resolves when finished or cancelled. */
  async say(text: string): Promise<void> {
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    const spoken = speakable(text);
    if (this.engine instanceof BrowserVoice) await waitForVoices();
    const noVoices = this.engine instanceof BrowserVoice && (!BrowserVoice.supported || !speechSynthesis.getVoices().length);
    const engine = settings.get('ttsEnabled') && !noVoices ? this.engine : this.silent;
    if (noVoices && settings.get('ttsEnabled') && !Speaker.toldNoVoices) {
      // say why the tutor is silent, once, instead of just being quiet
      Speaker.toldNoVoices = true;
      const linux = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
      void import('../ui/overlays').then(({ toast }) =>
        toast(
          linux
            ? "The tutor can't speak: this browser has no voices installed. On Linux, run: sudo apt install speech-dispatcher espeak-ng, then restart the browser. Replies still show as text."
            : "The tutor can't speak: this browser has no voices installed. Replies still show as text.",
          { ms: 15000 },
        ),
      );
    }
    this.speaking = true;
    let started = false;
    const onStart = () => {
      if (started) return;
      started = true;
      this.emit('start', text);
    };
    try {
      // speak sentence by sentence so long replies start quickly and can be interrupted cleanly
      for (const part of splitSentences(spoken)) {
        if (ctrl.signal.aborted) break;
        await engine.speak(part, { rate: settings.get('ttsRate'), signal: ctrl.signal, onStart });
      }
    } catch (e) {
      console.warn('Speech failed', e);
    } finally {
      if (this.ctrl === ctrl) {
        this.speaking = false;
        this.ctrl = null;
      }
      this.emit('end');
    }
  }

  stop() {
    this.ctrl?.abort();
    this.engine.cancel();
  }
}

let voicesReady: Promise<void> | null = null;
/** Chrome loads its voice list asynchronously; wait briefly for it the first time. */
export function waitForVoices(): Promise<void> {
  if (!BrowserVoice.supported) return Promise.resolve();
  voicesReady ??= new Promise<void>((resolve) => {
    if (speechSynthesis.getVoices().length) return resolve();
    const done = () => resolve();
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
  return voicesReady;
}

function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [text];
  // merge very short bits so the voice doesn't sound choppy
  const out: string[] = [];
  for (const p of parts.map((s) => s.trim()).filter(Boolean)) {
    if (out.length && (out[out.length - 1].length < 40 || p.length < 12)) out[out.length - 1] += ' ' + p;
    else out.push(p);
  }
  return out.length ? out : [text];
}

/* ================================================================== */
/* Speech to text                                                      */
/* ================================================================== */

export interface ListenerEvents {
  interim: string;
  final: string;
  state: 'idle' | 'listening';
  error: string;
  level: number;
}

export interface RecognitionEngine {
  supported: boolean;
  start(continuous?: boolean): Promise<void>;
  stop(): void;
}

/**
 * The browser's built-in recognition (Web Speech API). In Chrome and Edge the audio is sent
 * to Google's / Microsoft's servers to be transcribed; it's free and needs no key.
 */
export class Listener extends Emitter<ListenerEvents> {
  private rec: any = null;
  private wantOn = false;
  private continuous = false;
  private finalText = '';
  listening = false;
  private meter: MicMeter | null = null;
  /** Optional alternative engine (e.g. Whisper running locally). */
  alt: (RecognitionEngine & Emitter<ListenerEvents>) | null = null;

  /** Use an alternative engine when Settings asks for it; its events come out of this listener. */
  setAlt(engine: RecognitionEngine & Emitter<ListenerEvents>) {
    this.alt = engine;
    engine.on('interim', (t) => this.emit('interim', t));
    engine.on('final', (t) => this.emit('final', t));
    engine.on('error', (t) => {
      this.emit('error', t);
      this.wantOn = false;
      this.alt?.stop();
      this.setListening(false);
    });
  }

  static get supported() {
    return typeof window !== 'undefined' && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  private create() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = settings.get('sttLang');
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const t = r[0].transcript.trim();
          if (t) {
            if (this.continuous) this.emit('final', t);
            else this.finalText += (this.finalText ? ' ' : '') + t;
          }
        } else interim += r[0].transcript;
      }
      const show = (this.continuous ? '' : this.finalText + ' ') + interim;
      if (show.trim()) this.emit('interim', show.trim());
    };
    rec.onerror = (e: any) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      const msg =
        e.error === 'not-allowed'
          ? 'Microphone permission was blocked. Allow it in your browser’s site settings.'
          : e.error === 'network'
            ? 'Speech recognition needs an internet connection in this browser.'
            : `Speech recognition error: ${e.error}`;
      this.emit('error', msg);
      this.wantOn = false;
    };
    rec.onend = () => {
      // Browsers stop after silence; restart while the user still wants to talk.
      if (this.wantOn) {
        try {
          rec.start();
          return;
        } catch {
          /* fall through */
        }
      }
      this.setListening(false);
      if (!this.continuous && this.finalText.trim()) {
        this.emit('final', this.finalText.trim());
      }
      this.finalText = '';
    };
    return rec;
  }

  private setListening(on: boolean) {
    this.listening = on;
    this.emit('state', on ? 'listening' : 'idle');
    if (on) {
      this.meter ??= new MicMeter((v) => this.emit('level', v));
      this.meter.start();
    } else this.meter?.stop();
  }

  /** Start listening. continuous = hands-free (each pause sends a message). */
  async start(continuous: boolean) {
    if (this.alt && settings.get('sttEngine') === 'whisper') {
      this.continuous = continuous;
      this.wantOn = true;
      if (this.listening) return;
      this.setListening(true);
      await this.alt.start(continuous);
      return;
    }
    if (!Listener.supported) {
      this.emit('error', 'This browser has no built-in speech recognition. Try Chrome or Edge, or switch to the private, on-device option in Settings.');
      return;
    }
    if (this.listening) return;
    this.continuous = continuous;
    this.wantOn = true;
    this.finalText = '';
    this.rec = this.create();
    try {
      this.rec.start();
      this.setListening(true);
    } catch (e) {
      this.emit('error', String(e));
    }
  }

  stop() {
    this.wantOn = false;
    if (this.alt && settings.get('sttEngine') === 'whisper') {
      this.alt.stop();
      this.setListening(false);
      return;
    }
    try {
      this.rec?.stop();
    } catch {
      /* ignore */
    }
  }
}

/** Measures microphone loudness so the "You" tile can glow while you speak. */
export class MicMeter {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private raf = 0;
  constructor(private onLevel: (v: number) => void) {}

  async start() {
    if (this.stream) return;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      this.ctx = new AudioContext();
      const src = this.ctx.createMediaStreamSource(this.stream);
      const an = this.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const b of buf) sum += ((b - 128) / 128) ** 2;
        this.onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 5));
        this.raf = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      /* metering is optional */
    }
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.onLevel(0);
  }
}
