import { Frame, fmt, label, type AnimationDef, type AnimTheme } from './types';

const minus = (s: string) => s.replace(/-/g, '−');

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* Newton–Raphson                                                      */
/* ------------------------------------------------------------------ */

const NR_FUNCS: { name: string; f: (x: number) => number; df: (x: number) => number; x: [number, number]; y: [number, number] }[] = [
  { name: 'x³ − 2x − 5', f: (x) => x ** 3 - 2 * x - 5, df: (x) => 3 * x * x - 2, x: [-1, 4], y: [-12, 30] },
  { name: 'x² − 2', f: (x) => x * x - 2, df: (x) => 2 * x, x: [-0.5, 4], y: [-3, 12] },
  { name: 'cos x − x', f: (x) => Math.cos(x) - x, df: (x) => -Math.sin(x) - 1, x: [-1, 3], y: [-3.5, 2] },
  { name: 'eˣ − 3x', f: (x) => Math.exp(x) - 3 * x, df: (x) => Math.exp(x) - 3, x: [-0.5, 3], y: [-2, 8] },
];

/** x₀, x₁, … using x_{n+1} = x_n − f(x_n)/f′(x_n). Stops early if the gradient is flat. */
export function newtonSteps(f: (x: number) => number, df: (x: number) => number, x0: number, n: number): number[] {
  const xs = [x0];
  for (let i = 0; i < n; i++) {
    const x = xs[xs.length - 1];
    const g = df(x);
    if (!Number.isFinite(g) || Math.abs(g) < 1e-9) break;
    const next = x - f(x) / g;
    if (!Number.isFinite(next)) break;
    xs.push(next);
  }
  return xs;
}

export const newton: AnimationDef = {
  id: 'newton-raphson',
  title: 'Newton–Raphson',
  subject: 'Maths',
  description: 'Follow tangents down to the x-axis and watch the estimates close in on a root.',
  width: 640,
  height: 420,
  params: [
    { key: 'fn', label: 'Function', min: 0, max: NR_FUNCS.length - 1, step: 1, value: 0, format: (v) => NR_FUNCS[v].name },
    { key: 'x0', label: 'Start x₀', min: -0.5, max: 4, step: 0.05, value: 3, format: (v) => fmt(v, 2) },
    { key: 'steps', label: 'Steps', min: 0, max: 6, step: 1, value: 3 },
  ],
  draw(ctx, w, h, _t, p, th) {
    const F = NR_FUNCS[Math.round(p.fn)];
    const f = new Frame(40, 50, w - 250, h - 90, F.x[0], F.x[1], F.y[0], F.y[1]);
    const xt = ticks(F.x[0], F.x[1], 1);
    f.axes(ctx, th, { xTicks: xt, xLabels: xt.map((v) => minus(String(v))), xName: 'x', yName: 'y' });
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 2.6;
    f.curve(ctx, F.f);
    const xs = newtonSteps(F.f, F.df, p.x0, Math.round(p.steps));
    let lastLabelX = -1e9;
    // tangents and drops
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      const y = F.f(x);
      const inView = x >= F.x[0] && x <= F.x[1];
      if (!inView) break;
      // dashed drop from the axis to the curve
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = th.muted;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(f.X(x), f.Y(0));
      ctx.lineTo(f.X(x), f.Y(y));
      ctx.stroke();
      ctx.setLineDash([]);
      if (i < xs.length - 1) {
        const next = xs[i + 1];
        ctx.strokeStyle = th.orange;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(f.X(x), f.Y(y));
        ctx.lineTo(f.X(next), f.Y(0));
        ctx.stroke();
      }
      dot(ctx, f.X(x), f.Y(0), 4.5, i === xs.length - 1 ? th.green : th.blue);
      if (Math.abs(f.X(x) - lastLabelX) > 22) {
        label(ctx, `x${sub(i)}`, f.X(x), f.Y(0) + (y > 0 ? 14 : -14), th.blue, { align: "center", italic: true, size: 13 });
        lastLabelX = f.X(x);
      }
    }
    // table of iterates
    const tx = w - 196;
    label(ctx, `f(x) = ${F.name}`, tx, 24, th.ink, { bold: true, size: 15 });
    label(ctx, "xₙ₊₁ = xₙ − f(xₙ) / f′(xₙ)", tx, 48, th.muted, { size: 13 });
    xs.forEach((x, i) => {
      const y = 86 + i * 26;
      label(ctx, `x${sub(i)} =`, tx, y, th.muted, { size: 14, italic: true });
      label(ctx, minus(x.toFixed(6)), tx + 44, y, i === xs.length - 1 ? th.green : th.ink, { size: 14, bold: i === xs.length - 1 });
    });
    if (xs.length > 1) {
      const err = Math.abs(F.f(xs[xs.length - 1]));
      label(ctx, `|f(x${sub(xs.length - 1)})| = ${err < 1e-6 ? err.toExponential(1) : err.toFixed(6)}`, tx, 86 + xs.length * 26 + 6, th.muted, { size: 13 });
    }
  },
};

const SUBS = '₀₁₂₃₄₅₆₇₈₉';
const sub = (n: number) => String(n).split('').map((d) => SUBS[+d]).join('');

function ticks(lo: number, hi: number, step: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) if (Math.abs(v) > 1e-9) out.push(Math.round(v * 100) / 100);
  return out;
}

/* ------------------------------------------------------------------ */
/* Binomial distribution                                                */
/* ------------------------------------------------------------------ */

/** P(X = r) for r = 0..n, X ~ B(n, p). */
export function binomialPmf(n: number, p: number): number[] {
  const out: number[] = [];
  if (p <= 0) return Array.from({ length: n + 1 }, (_, r) => (r === 0 ? 1 : 0));
  if (p >= 1) return Array.from({ length: n + 1 }, (_, r) => (r === n ? 1 : 0));
  let v = (1 - p) ** n;
  for (let r = 0; r <= n; r++) {
    out.push(v);
    v = (v * (n - r) * p) / ((r + 1) * (1 - p));
  }
  return out;
}

const MODES = ['P(X = k)', 'P(X ≤ k)', 'P(X ≥ k)'];

export const binomial: AnimationDef = {
  id: 'binomial',
  title: 'Binomial distribution',
  subject: 'Maths',
  description: 'Change n and p and see P(X = k), P(X ≤ k) or P(X ≥ k) as shaded bars.',
  width: 640,
  height: 400,
  params: [
    { key: 'n', label: 'Trials n', min: 1, max: 40, step: 1, value: 10 },
    { key: 'p', label: 'Probability p', min: 0, max: 1, step: 0.01, value: 0.3, format: (v) => fmt(v, 2) },
    { key: 'k', label: 'k', min: 0, max: 40, step: 1, value: 3 },
    { key: 'mode', label: 'Show', min: 0, max: 2, step: 1, value: 1, format: (v) => MODES[v] },
  ],
  draw(ctx, w, h, _t, p, th) {
    const n = Math.round(p.n);
    const k = Math.min(n, Math.round(p.k));
    const mode = Math.round(p.mode);
    const pmf = binomialPmf(n, p.p);
    const top = Math.max(...pmf) * 1.15 || 1;
    const f = new Frame(48, 56, w - 84, h - 110, -0.7, n + 0.7, 0, top);
    const step = n <= 12 ? 1 : n <= 24 ? 2 : 5;
    const xt = Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step);
    const yStep = niceStep(top);
    const yt = Array.from({ length: Math.floor(top / yStep) }, (_, i) => (i + 1) * yStep);
    f.axes(ctx, th, { xTicks: xt, xLabels: xt.map(String), yTicks: yt, yLabels: yt.map((v) => fmt(v, yStep < 0.1 ? 2 : 1)), grid: true, xName: 'x' });
    const inSet = (r: number) => (mode === 0 ? r === k : mode === 1 ? r <= k : r >= k);
    const bw = Math.max(2, f.sx * 0.72);
    let prob = 0;
    pmf.forEach((v, r) => {
      const on = inSet(r);
      if (on) prob += v;
      ctx.fillStyle = on ? th.blue : th.dark ? 'rgba(200,210,230,0.28)' : 'rgba(30,40,60,0.16)';
      const x = f.X(r) - bw / 2;
      ctx.fillRect(x, f.Y(v), bw, f.Y(0) - f.Y(v));
    });
    const sym = ['=', '≤', '≥'][mode];
    label(ctx, `X ~ B(${n}, ${fmt(p.p, 2)})`, 48, 24, th.ink, { bold: true, size: 15 });
    label(ctx, `P(X ${sym} ${k}) = ${prob.toFixed(4)}`, w - 36, 24, th.blue, { bold: true, size: 15, align: 'right' });
    const mean = n * p.p;
    const variance = mean * (1 - p.p);
    label(ctx, `Mean np = ${fmt(mean, 2)}    Variance np(1 − p) = ${fmt(variance, 2)}`, 48, h - 22, th.muted, { size: 13 });
  },
};

function niceStep(top: number): number {
  const raw = top / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * mag;
}

/* ------------------------------------------------------------------ */
/* Maclaurin series                                                     */
/* ------------------------------------------------------------------ */

const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));

const SERIES: { name: string; f: (x: number) => number; coef: (k: number) => number; x: [number, number]; y: [number, number] }[] = [
  { name: 'sin x', f: Math.sin, coef: (k) => (k % 2 ? (-1) ** ((k - 1) / 2) / fact(k) : 0), x: [-8, 8], y: [-3, 3] },
  { name: 'cos x', f: Math.cos, coef: (k) => (k % 2 ? 0 : (-1) ** (k / 2) / fact(k)), x: [-8, 8], y: [-3, 3] },
  { name: 'eˣ', f: Math.exp, coef: (k) => 1 / fact(k), x: [-4, 3], y: [-2, 12] },
  { name: 'ln(1 + x)', f: (x) => (x > -1 ? Math.log(1 + x) : NaN), coef: (k) => (k === 0 ? 0 : (-1) ** (k + 1) / k), x: [-1.5, 2.5], y: [-3, 2] },
];

/** The first `terms` non-zero terms of the series, as [power, coefficient] pairs. */
export function maclaurinTerms(fn: number, terms: number): [number, number][] {
  const s = SERIES[fn];
  const out: [number, number][] = [];
  for (let k = 0; out.length < terms && k < 60; k++) {
    const c = s.coef(k);
    if (c !== 0) out.push([k, c]);
  }
  return out;
}

function seriesLabel(terms: [number, number][]): string {
  const sup = (n: number) => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]).join('');
  return terms
    .map(([k, c], i) => {
      const neg = c < 0;
      const a = Math.abs(c);
      // show 1/k! style coefficients as fractions
      const den = Math.round(1 / a);
      const coef = Math.abs(1 / a - den) < 1e-9 && den !== 1 ? `x${k > 1 ? sup(k) : ''}/${den}` : `${a === 1 && k ? '' : fmt(a, 3).replace(/\.?0+$/, '')}${k ? 'x' + (k > 1 ? sup(k) : '') : ''}`;
      return (i === 0 ? (neg ? '−' : '') : neg ? ' − ' : ' + ') + coef;
    })
    .join('');
}

export const maclaurin: AnimationDef = {
  id: 'maclaurin',
  title: 'Maclaurin series',
  subject: 'Further Maths',
  description: 'Add terms one at a time and watch the polynomial hug the curve further from 0.',
  width: 640,
  height: 420,
  params: [
    { key: 'fn', label: 'Function', min: 0, max: SERIES.length - 1, step: 1, value: 0, format: (v) => SERIES[v].name },
    { key: 'terms', label: 'Terms', min: 1, max: 9, step: 1, value: 3 },
  ],
  draw(ctx, w, h, _t, p, th: AnimTheme) {
    const S = SERIES[Math.round(p.fn)];
    const terms = maclaurinTerms(Math.round(p.fn), Math.round(p.terms));
    const poly = (x: number) => terms.reduce((acc, [k, c]) => acc + c * x ** k, 0);
    const f = new Frame(36, 64, w - 72, h - 110, S.x[0], S.x[1], S.y[0], S.y[1]);
    const step = S.x[1] - S.x[0] > 10 ? 2 : 1;
    const xt = ticks(S.x[0], S.x[1], step);
    f.axes(ctx, th, { xTicks: xt, xLabels: xt.map((v) => minus(String(v))), xName: 'x', yName: 'y' });
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 2.6;
    f.curve(ctx, S.f, S.x[0], S.x[1], 500);
    ctx.strokeStyle = th.orange;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    f.curve(ctx, poly, S.x[0], S.x[1], 500);
    ctx.setLineDash([]);
    ctx.restore();
    label(ctx, `y = ${S.name}`, 36, 22, th.ink, { bold: true, size: 15 });
    label(ctx, `≈ ${seriesLabel(terms)}`, 36, 44, th.orange, { size: 14 });
  },
};
