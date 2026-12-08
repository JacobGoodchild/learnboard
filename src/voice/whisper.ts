import { Emitter } from '../core/events';
import { isCached, uncache } from '../core/modelCache';
import type { ListenerEvents, RecognitionEngine } from './speech';
import { resample } from './whisperFeatures';
import { WHISPER_FILES, WHISPER_REPO } from './whisperInfo';

export { WHISPER_SIZE_MB } from './whisperInfo';

export function isWhisperCached() {
  return isCached(WHISPER_FILES.map((f) => WHISPER_REPO + f));
}

export function deleteWhisper() {
  return uncache(WHISPER_FILES.map((f) => WHISPER_REPO + f));
}

/* ---------------- the worker ---------------- */

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
let progressListener: ((text: string, progress?: number) => void) | null = null;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') progressListener?.(m.text, m.progress);
    else if (m.type === 'result') pending.get(m.id)?.resolve(m.text), pending.delete(m.id);
    else if (m.type === 'error' && m.id != null) pending.get(m.id)?.reject(new Error(m.message)), pending.delete(m.id);
  };
  return worker;
}

/** Download (if needed) and start the recogniser. */
export function loadWhisper(onProgress?: (text: string, progress?: number) => void): Promise<void> {
  if (onProgress) progressListener = onProgress;
  if (ready) return ready;
  const w = getWorker();
  ready = new Promise<void>((resolve, reject) => {
    const onMsg = (e: MessageEvent) => {
      if (e.data.type === 'ready') {
        w.removeEventListener('message', onMsg);
        resolve();
      } else if (e.data.type === 'error' && e.data.id == null) {
        w.removeEventListener('message', onMsg);
        ready = null;
        reject(new Error(e.data.message));
      }
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ type: 'load' });
  });
  return ready;
}

function transcribe(audio: Float32Array): Promise<string> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ type: 'run', id, audio }, [audio.buffer]);
  });
}

/** Things Whisper tends to "hear" in silence or noise. */
const NOISE = /^[\s.,!?-]*$|^\s*[[(].*[\])]\s*$|^\s*(you|thank you\.?|thanks for watching!?)\s*$/i;

/* ---------------- recording ---------------- */

/**
 * Records from the microphone and transcribes on this device. Push-to-talk sends the whole clip
 * when you let go; hands-free splits your speech at pauses.
 */
export class WhisperEngine extends Emitter<ListenerEvents> implements RecognitionEngine {
  supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof Worker !== 'undefined';
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private node: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private continuous = false;
  private voiced = 0;
  private silentFor = 0;
  private queue: Promise<void> = Promise.resolve();
  private session = 0;

  async start(continuous = false) {
    this.continuous = continuous;
    this.chunks = [];
    this.voiced = 0;
    this.silentFor = 0;
    const session = ++this.session;
    loadWhisper().catch((e) => this.emit('error', `Speech recognition could not start: ${e.message}`));
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch {
      this.emit('error', 'Microphone permission was blocked. Allow it in your browser’s site settings.');
      return;
    }
    // stopped (or restarted) while the microphone was starting up
    if (session !== this.session) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    const rate = this.ctx.sampleRate;
    this.node.onaudioprocess = (e) => {
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      this.chunks.push(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      const dt = data.length / rate;
      if (rms > 0.015) {
        this.voiced += dt;
        this.silentFor = 0;
      } else this.silentFor += dt;
      if (this.continuous) {
        const length = this.chunks.length * dt;
        if ((this.voiced > 0.3 && this.silentFor > 0.8) || length > 25) this.flush(rate);
        else if (this.voiced === 0 && length > 2) this.chunks.splice(0, this.chunks.length - 2); // keep a little lead-in
      }
    };
    src.connect(this.node);
    this.node.connect(this.ctx.destination);
  }

  stop() {
    this.session++;
    const rate = this.ctx?.sampleRate ?? 16000;
    if (this.voiced > 0.15 || !this.continuous) this.flush(rate);
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  private flush(rate: number) {
    const chunks = this.chunks;
    const voiced = this.voiced;
    this.chunks = [];
    this.voiced = 0;
    this.silentFor = 0;
    if (voiced < 0.15 || !chunks.length) return;
    const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) {
      all.set(c, o);
      o += c.length;
    }
    const audio = resample(all, rate);
    this.emit('interim', 'Transcribing…');
    this.queue = this.queue.then(async () => {
      try {
        const text = await transcribe(audio);
        if (text && !NOISE.test(text)) this.emit('final', text);
        else this.emit('interim', '');
      } catch (e) {
        this.emit('error', `Speech recognition failed: ${(e as Error).message}`);
      }
    });
  }
}
