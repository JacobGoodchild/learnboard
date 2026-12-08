import { Frame, fmt, label, type AnimationDef } from './types';

/* ------------------------------------------------------------------ */
/* Transformations of graphs: y = a·f(b(x + c)) + d                    */
/* ------------------------------------------------------------------ */

const BASES: { name: string; f: (x: number) => number; tex: (inner: string) => string }[] = [
  { name: 'x²', f: (x) => x * x, tex: (u) => `(${u})²` },
  { name: 'sin x', f: Math.sin, tex: (u) => `sin(${u})` },
  { name: 'eˣ', f: Math.exp, tex: (u) => `e^(${u})` },
  { name: '|x|', f: Math.abs, tex: (u) => `|${u}|` },
  { name: 'x³', f: (x) => x * x * x, tex: (u) => `(${u})³` },
];

const n1 = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r).replace('-', '−') : r.toFixed(1).replace('-', '−');
};

/** "y = 2 sin(3(x + 1)) − 1", leaving out anything that does nothing. */
export function transformLabel(base: number, a: number, b: number, c: number, d: number) {
  const B = BASES[base];
  let x = 'x';
  if (Math.abs(c) >= 0.05) x = `x ${c > 0 ? '+' : '−'} ${n1(Math.abs(c))}`;
  let inner = x;
  if (Math.abs(b - 1) >= 0.05) inner = Math.abs(b + 1) < 0.05 ? (x === 'x' ? '−x' : `−(${x})`) : x === 'x' ? `${n1(b)}x` : `${n1(b)}(${x})`;
  let core = B.tex(inner);
  if (core === '(x)²') core = 'x²';
  if (core === '(x)³') core = 'x³';
  if (core === 'e^(x)') core = 'eˣ';
  if (core === 'sin(x)') core = 'sin x';
  let s = core;
  if (Math.abs(a - 1) >= 0.05) s = Math.abs(a + 1) < 0.05 ? `−${core}` : `${n1(a)}${core}`;
  if (Math.abs(d) >= 0.05) s += ` ${d > 0 ? '+' : '−'} ${n1(Math.abs(d))}`;
  return `y = ${s}`;
}

export const transforms: AnimationDef = {
  id: 'transformations',
  title: 'Transformations of graphs',
  subject: 'Maths',
  description: 'Stretch, reflect and translate a graph: y = a f(b(x + c)) + d.',
  width: 620,
  height: 420,
  params: [
    { key: 'fn', label: 'Graph', min: 0, max: BASES.length - 1, step: 1, value: 0, format: (v) => BASES[v].name },
    { key: 'a', label: 'a (vertical stretch)', min: -3, max: 3, step: 0.1, value: 1, format: n1 },
    { key: 'b', label: 'b (horizontal stretch)', min: -3, max: 3, step: 0.1, value: 1, format: n1 },
    { key: 'c', label: 'c (shift left)', min: -4, max: 4, step: 0.1, value: 0, format: n1 },
    { key: 'd', label: 'd (shift up)', min: -4, max: 4, step: 0.1, value: 0, format: n1 },
  ],
  draw(ctx, w, h, _t, p, th) {
    const base = BASES[Math.round(p.fn)];
    // b = 0 would squash everything onto one value; nudge it
    const b = Math.abs(p.b) < 0.05 ? 0.05 : p.b;
    const g = (x: number) => p.a * base.f(b * (x + p.c)) + p.d;
    const f = new Frame(36, 48, w - 72, h - 84, -6, 6, -5, 5);
    const ticks = [-6, -4, -2, 2, 4, 6];
    const yt = [-4, -2, 2, 4];
    f.axes(ctx, th, { xTicks: ticks, xLabels: ticks.map(String), yTicks: yt, yLabels: yt.map(String), grid: true, xName: 'x', yName: 'y' });
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = th.muted;
    ctx.lineWidth = 2;
    f.curve(ctx, base.f, -6, 6, 400);
    ctx.setLineDash([]);
    ctx.strokeStyle = th.blue;
    ctx.lineWidth = 3;
    f.curve(ctx, g, -6, 6, 600);
    ctx.restore();
    label(ctx, transformLabel(Math.round(p.fn), p.a, b, p.c, p.d), 36, 20, th.blue, { bold: true, size: 15 });
    label(ctx, `dashed: y = ${base.name}`, w - 36, 20, th.muted, { align: 'right', size: 13 });
  },
};

/* ------------------------------------------------------------------ */
/* The normal distribution                                              */
/* ------------------------------------------------------------------ */

/** Error function (Abramowitz & Stegun 7.1.26, accurate to about 1e-7). */
export function erf(x: number) {
  const s = Math.sign(x);
  x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}

export const normalCdf = (x: number, mu: number, sigma: number) => 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));

export const normal: AnimationDef = {
  id: 'normal',
  title: 'Normal distribution',
  subject: 'Maths',
  description: 'Change μ and σ and see P(a < X < b) as a shaded area.',
  width: 620,
  height: 400,
  params: [
    { key: 'mu', label: 'Mean μ', min: -3, max: 3, step: 0.1, value: 0, format: n1 },
    { key: 'sigma', label: 'Standard deviation σ', min: 0.4, max: 3, step: 0.1, value: 1, format: n1 },
    { key: 'a', label: 'Lower limit a', min: -8, max: 8, step: 0.1, value: -1, format: n1 },
    { key: 'b', label: 'Upper limit b', min: -8, max: 8, step: 0.1, value: 1, format: n1 },
  ],
  draw(ctx, w, h, _t, p, th) {
    const { mu, sigma } = p;
    const lo = Math.min(p.a, p.b);
    const hi = Math.max(p.a, p.b);
    const pdf = (x: number) => Math.exp(-0.5 * ((x - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI));
    const peak = pdf(mu);
    const f = new Frame(36, 56, w - 72, h - 110, -8, 8, 0, peak * 1.18);
    const ticks = [-8, -6, -4, -2, 0, 2, 4, 6, 8];
    f.axes(ctx, th, { xTicks: ticks, xLabels: ticks.map(String), grid: false, xName: 'x' });
    // shaded probability
    ctx.beginPath();
    ctx.moveTo(f.X(lo), f.Y(0));
    for (let i = 0; i <= 200; i++) {
      const x = lo + ((hi - lo) * i) / 200;
      ctx.lineTo(f.X(x), f.Y(pdf(x)));
    }
    ctx.lineTo(f.X(hi), f.Y(0));
    ctx.closePath();
    ctx.fillStyle = th.dark ? 'rgba(96, 165, 250, 0.3)' : 'rgba(47, 111, 214, 0.22)';
    ctx.fill();
    // mean line
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = th.muted;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(f.X(mu), f.Y(0));
    ctx.lineTo(f.X(mu), f.Y(peak));
    ctx.stroke();
    ctx.setLineDash([]);
    // curve
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 2.6;
    f.curve(ctx, pdf, -8, 8, 500);
    // limits
    ctx.strokeStyle = th.blue;
    ctx.lineWidth = 2;
    for (const x of [lo, hi]) {
      ctx.beginPath();
      ctx.moveTo(f.X(x), f.Y(0));
      ctx.lineTo(f.X(x), f.Y(pdf(x)));
      ctx.stroke();
    }
    const prob = normalCdf(hi, mu, sigma) - normalCdf(lo, mu, sigma);
    label(ctx, `X ~ N(${n1(mu)}, ${fmt(sigma * sigma, 2)})`, 36, 22, th.ink, { bold: true, size: 15 });
    label(ctx, `P(${n1(lo)} < X < ${n1(hi)}) = ${prob.toFixed(4)}`, w - 36, 22, th.blue, { bold: true, size: 15, align: 'right' });
    const z1 = (lo - mu) / sigma;
    const z2 = (hi - mu) / sigma;
    label(ctx, `Standardised: P(${fmt(z1, 2)} < Z < ${fmt(z2, 2)})`, 36, h - 24, th.muted, { size: 13 });
    label(ctx, 'μ', f.X(mu) + 7, f.Y(peak) - 12, th.muted, { align: 'left', italic: true });
  },
};
