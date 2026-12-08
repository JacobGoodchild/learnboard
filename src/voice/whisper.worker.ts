/// <reference lib="webworker" />
/**
 * On-device speech recognition with Whisper base.en (MIT-licensed weights, ONNX export from
 * onnx-community) run by onnxruntime-web, off the main thread so the board stays smooth.
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { cachedFetch } from '../core/modelCache';
import { decodeByteLevel } from '../handwriting/bytelevel';
import { logMel } from './whisperFeatures';
import { WHISPER_FILES, WHISPER_REPO, WHISPER_SIZE_MB } from './whisperInfo';

ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href } as any;
ort.env.wasm.numThreads = 1;

const SOT = 50257;
const NO_TIMESTAMPS = 50362;
const EOT = 50256;
const LAYERS = 6;
const HEADS = 8;
const HEAD_DIM = 64;

let encoder: ort.InferenceSession | null = null;
let decoder: ort.InferenceSession | null = null;
let vocab: string[] = [];

const post = (m: any) => (self as unknown as Worker).postMessage(m);

async function load() {
  if (encoder) return;
  const loaded: Record<string, number> = {};
  const report = () => {
    const total = Object.values(loaded).reduce((a, b) => a + b, 0);
    post({ type: 'progress', text: `Downloading speech recognition: ${Math.round(total / 1e6)} of ${WHISPER_SIZE_MB} MB`, progress: Math.min(1, total / (WHISPER_SIZE_MB * 1e6)) });
  };
  const [enc, dec, tok] = await Promise.all(
    WHISPER_FILES.map((f) => cachedFetch(WHISPER_REPO + f, (l) => ((loaded[f] = l), report()))),
  );
  post({ type: 'progress', text: 'Starting speech recognition…' });
  encoder = await ort.InferenceSession.create(new Uint8Array(enc), { executionProviders: ['wasm'] });
  decoder = await ort.InferenceSession.create(new Uint8Array(dec), { executionProviders: ['wasm'] });
  const v: Record<string, number> = JSON.parse(new TextDecoder().decode(tok)).model.vocab;
  vocab = [];
  for (const [k, i] of Object.entries(v)) vocab[i] = k;
}

function argmax(data: Float32Array, off: number, n: number) {
  let best = 0;
  let bv = -Infinity;
  for (let i = 0; i < n; i++) {
    if (data[off + i] > bv) {
      bv = data[off + i];
      best = i;
    }
  }
  return best;
}

async function transcribe(audio: Float32Array): Promise<string> {
  await load();
  const feats = logMel(audio);
  const { last_hidden_state } = await encoder!.run({ input_features: new ort.Tensor('float32', feats, [1, 80, 3000]) });
  const empty = () => new ort.Tensor('float32', new Float32Array(0), [1, HEADS, 0, HEAD_DIM]);
  let past: Record<string, ort.Tensor> = {};
  for (let l = 0; l < LAYERS; l++)
    for (const w of ['decoder', 'encoder'])
      for (const kv of ['key', 'value']) past[`past_key_values.${l}.${w}.${kv}`] = empty();
  const out: number[] = [];
  let input = [SOT, NO_TIMESTAMPS];
  let first = true;
  // roughly 4 tokens a second of speech, plus slack
  const maxTokens = Math.min(220, 20 + Math.ceil((audio.length / 16000) * 6));
  for (let step = 0; step < maxTokens; step++) {
    const res = await decoder!.run({
      input_ids: new ort.Tensor('int64', BigInt64Array.from(input.map((i) => BigInt(i))), [1, input.length]),
      encoder_hidden_states: last_hidden_state,
      use_cache_branch: new ort.Tensor('bool', [!first], [1]),
      ...past,
    });
    const logits = res.logits;
    const V = logits.dims[2];
    const next = argmax(logits.data as Float32Array, (input.length - 1) * V, V);
    const np: Record<string, ort.Tensor> = {};
    for (let l = 0; l < LAYERS; l++)
      for (const kv of ['key', 'value']) {
        np[`past_key_values.${l}.decoder.${kv}`] = res[`present.${l}.decoder.${kv}`];
        np[`past_key_values.${l}.encoder.${kv}`] = first ? res[`present.${l}.encoder.${kv}`] : past[`past_key_values.${l}.encoder.${kv}`];
      }
    past = np;
    first = false;
    if (next === EOT) break;
    // a token repeated many times in a row means the model is stuck
    if (out.length > 6 && out.slice(-6).every((t) => t === next)) break;
    out.push(next);
    input = [next];
  }
  return decodeByteLevel(out.filter((t) => t < EOT).map((t) => vocab[t] ?? '')).trim();
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      await load();
      post({ type: 'ready' });
    } else if (m.type === 'run') {
      const text = await transcribe(m.audio);
      post({ type: 'result', id: m.id, text });
    }
  } catch (err) {
    post({ type: 'error', id: m.id, message: (err as Error).message || String(err) });
  }
};
