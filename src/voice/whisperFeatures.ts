/**
 * Whisper's input features: an 80-band log-mel spectrogram of 30 s of 16 kHz audio, computed the
 * same way as the reference feature extractor (Hann window 400, hop 160, Slaney mel scale).
 */

export const SAMPLE_RATE = 16000;
const N_FFT = 400;
const HOP = 160;
const N_MELS = 80;
const N_FRAMES = 3000;
const N_BINS = N_FFT / 2 + 1;

function hzToMel(f: number) {
  const fsp = 200 / 3;
  if (f < 1000) return f / fsp;
  return 1000 / fsp + Math.log(f / 1000) / (Math.log(6.4) / 27);
}

function melToHz(m: number) {
  const fsp = 200 / 3;
  const minLog = 1000 / fsp;
  if (m < minLog) return m * fsp;
  return 1000 * Math.exp((Math.log(6.4) / 27) * (m - minLog));
}

let filters: Float32Array | null = null;
/** Mel filterbank, N_MELS × N_BINS, Slaney-normalised. */
export function melFilters(): Float32Array {
  if (filters) return filters;
  const out = new Float32Array(N_MELS * N_BINS);
  const fftFreqs = Array.from({ length: N_BINS }, (_, i) => (i * SAMPLE_RATE) / N_FFT);
  const lo = hzToMel(0);
  const hi = hzToMel(SAMPLE_RATE / 2);
  const hz = Array.from({ length: N_MELS + 2 }, (_, i) => melToHz(lo + ((hi - lo) * i) / (N_MELS + 1)));
  for (let m = 0; m < N_MELS; m++) {
    const enorm = 2 / (hz[m + 2] - hz[m]);
    for (let k = 0; k < N_BINS; k++) {
      const lower = (fftFreqs[k] - hz[m]) / (hz[m + 1] - hz[m]);
      const upper = (hz[m + 2] - fftFreqs[k]) / (hz[m + 2] - hz[m + 1]);
      out[m * N_BINS + k] = Math.max(0, Math.min(lower, upper)) * enorm;
    }
  }
  return (filters = out);
}

let trig: { cos: Float32Array; sin: Float32Array; win: Float32Array } | null = null;
function tables() {
  if (trig) return trig;
  const cos = new Float32Array(N_BINS * N_FFT);
  const sin = new Float32Array(N_BINS * N_FFT);
  for (let k = 0; k < N_BINS; k++) {
    for (let n = 0; n < N_FFT; n++) {
      const a = (2 * Math.PI * k * n) / N_FFT;
      cos[k * N_FFT + n] = Math.cos(a);
      sin[k * N_FFT + n] = Math.sin(a);
    }
  }
  const win = new Float32Array(N_FFT);
  for (let n = 0; n < N_FFT; n++) win[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT);
  return (trig = { cos, sin, win });
}

/** Log-mel features [80 × 3000] for up to 30 s of mono 16 kHz audio. */
export function logMel(audio: Float32Array): Float32Array {
  const N = 30 * SAMPLE_RATE;
  const x = audio.length > N ? audio.subarray(0, N) : audio;
  const len = x.length;
  const pad = N_FFT / 2;
  // centre padding with reflection; beyond the audio the signal is zero (padded to 30 s)
  const sample = (j: number) => {
    const i = j - pad;
    if (i < 0) return x[-i] ?? 0;
    if (i < len) return x[i];
    if (i < N) return 0;
    return 0;
  };
  const { cos, sin, win } = tables();
  const mel = melFilters();
  const out = new Float32Array(N_MELS * N_FRAMES);
  const power = new Float32Array(N_BINS);
  const frame = new Float32Array(N_FFT);
  // frames that touch real audio; the rest are silence
  const active = Math.min(N_FRAMES, Math.ceil((len + pad) / HOP) + 1);
  let max = -Infinity;
  const silent = Math.log10(1e-10);
  for (let t = 0; t < N_FRAMES; t++) {
    if (t >= active) {
      for (let m = 0; m < N_MELS; m++) out[m * N_FRAMES + t] = silent;
      continue;
    }
    for (let n = 0; n < N_FFT; n++) frame[n] = sample(t * HOP + n) * win[n];
    for (let k = 0; k < N_BINS; k++) {
      let re = 0;
      let im = 0;
      const o = k * N_FFT;
      for (let n = 0; n < N_FFT; n++) {
        re += frame[n] * cos[o + n];
        im -= frame[n] * sin[o + n];
      }
      power[k] = re * re + im * im;
    }
    for (let m = 0; m < N_MELS; m++) {
      let s = 0;
      const o = m * N_BINS;
      for (let k = 0; k < N_BINS; k++) s += mel[o + k] * power[k];
      const v = Math.log10(Math.max(s, 1e-10));
      out[m * N_FRAMES + t] = v;
      if (v > max) max = v;
    }
  }
  if (max === -Infinity) max = silent;
  const floor = max - 8;
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], floor) + 4) / 4;
  return out;
}

/** Linear resampling to 16 kHz (good enough for speech). */
export function resample(input: Float32Array, rate: number): Float32Array {
  if (rate === SAMPLE_RATE) return input;
  const ratio = rate / SAMPLE_RATE;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const p = i * ratio;
    const a = Math.floor(p);
    const f = p - a;
    out[i] = input[a] * (1 - f) + (input[a + 1] ?? input[a]) * f;
  }
  return out;
}
