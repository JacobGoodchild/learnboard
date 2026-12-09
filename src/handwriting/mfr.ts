import type { MathRecognizer } from './convert';
import { decodeByteLevel } from './bytelevel';
import { tidyLatex } from './tidy';
import { cachedFetch, isCached } from '../core/modelCache';

/**
 * Handwriting → LaTeX using Pix2Text-MFR 1.5 (MIT licence, by breezedeus), a TrOCR-style
 * formula reader trained on printed and handwritten maths. It runs entirely in the browser with
 * onnxruntime-web (MIT). The model (~120 MB) downloads once from Hugging Face and is then kept
 * in the browser's cache.
 */

/** Pinned to one exact version, and each file's fingerprint is checked, so a changed file is never used. */
const REPO = 'https://huggingface.co/breezedeus/pix2text-mfr-1.5/resolve/1cef9f0bdcd6a4c63df7de1311fb0894593340cc/';
const SHA256: Record<string, string> = {
  'encoder_model.onnx': '080a3f660f08bc9ebcacdd96e34be6b6400f8c7e62d7cd0dd8251badc37f610b',
  'decoder_model.onnx': '917deb98e91a0453c5f234f58a0f32f9fb037de8527c7eb4ed394daf9e692f2a',
  'tokenizer.json': '4ffbeb2143e6a38324bb6111b7a8109530d38a076a8439aa5777535f0a32758a',
};
/** The site's own copy, added when it's built (see the deploy workflow), for networks that block Hugging Face. */
const MIRROR = new URL(`${import.meta.env.BASE_URL}models/mfr/`, location.href).href;
const get = (file: string, onProgress?: (loaded: number) => void) => cachedFetch(REPO + file, onProgress, { mirrors: [MIRROR + file], sha256: SHA256[file] });
export const MFR_SIZE_MB = 120;
const SIZE = 384;
export function isMfrCached(): Promise<boolean> {
  return isCached([REPO + 'encoder_model.onnx', REPO + 'decoder_model.onnx']);
}

/** Image → normalised CHW float tensor data (stretched to 384×384, like the model's processor). */
function toPixels(src: HTMLCanvasElement): Float32Array {
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const out = new Float32Array(3 * SIZE * SIZE);
  const plane = SIZE * SIZE;
  for (let i = 0; i < plane; i++) {
    out[i] = data[i * 4] / 127.5 - 1;
    out[plane + i] = data[i * 4 + 1] / 127.5 - 1;
    out[2 * plane + i] = data[i * 4 + 2] / 127.5 - 1;
  }
  return out;
}

export async function loadMfr(onProgress?: (text: string, progress?: number) => void): Promise<MathRecognizer> {
  const ort = await import('onnxruntime-web/wasm');
  const wasm = await import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url');
  ort.env.wasm.wasmPaths = { wasm: wasm.default } as any;
  ort.env.wasm.numThreads = 1; // GitHub Pages can't enable cross-origin isolation for threads

  let encBytes = 0;
  let decBytes = 0;
  const report = () => {
    const mb = Math.round((encBytes + decBytes) / 1e6);
    onProgress?.(`Downloading the handwriting reader: ${mb} of ${MFR_SIZE_MB} MB`, Math.min(1, (encBytes + decBytes) / (MFR_SIZE_MB * 1e6)));
  };
  const [enc, dec, tok] = await Promise.all([
    get('encoder_model.onnx', (l) => ((encBytes = l), report())),
    get('decoder_model.onnx', (l) => ((decBytes = l), report())),
    get('tokenizer.json'),
  ]);
  onProgress?.('Starting the handwriting reader…');
  const encoder = await ort.InferenceSession.create(new Uint8Array(enc), { executionProviders: ['wasm'] });
  const decoder = await ort.InferenceSession.create(new Uint8Array(dec), { executionProviders: ['wasm'] });
  const vocab: Record<string, number> = JSON.parse(new TextDecoder().decode(tok)).model.vocab;
  const inv: string[] = [];
  for (const [k, v] of Object.entries(vocab)) inv[v] = k;

  return {
    name: 'Pix2Text formula reader (on your device)',
    async recognize(image, progress) {
      progress?.('Reading your handwriting…');
      const pixels = toPixels(image);
      const { last_hidden_state } = await encoder.run({ pixel_values: new ort.Tensor('float32', pixels, [1, 3, SIZE, SIZE]) });
      const ids: number[] = [1];
      for (let step = 0; step < 160; step++) {
        const input = new ort.Tensor('int64', BigInt64Array.from(ids.map((i) => BigInt(i))), [1, ids.length]);
        const { logits } = await decoder.run({ input_ids: input, encoder_hidden_states: last_hidden_state });
        const V = logits.dims[2];
        const data = logits.data as Float32Array;
        const off = (ids.length - 1) * V;
        let best = 0;
        let bv = -Infinity;
        for (let v = 0; v < V; v++) {
          if (data[off + v] > bv) {
            bv = data[off + v];
            best = v;
          }
        }
        if (best === 2) break;
        ids.push(best);
      }
      const raw = decodeByteLevel(ids.slice(1).map((i) => inv[i] ?? ''));
      return tidyLatex(raw);
    },
  };
}
