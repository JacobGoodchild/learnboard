/**
 * Expanding brackets and factorising quadratics, with the working, for the scripted demo tutor.
 */

import { parsePoly, polyTex, type Term } from './polyCalc';

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
type Frac = Term['c'];
const frac = (n: number, d = 1): Frac => {
  if (d < 0) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1;
  return { n: n / g, d: d / g };
};
const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);

function product(a: Term[], b: Term[]): Term[] {
  const out: Term[] = [];
  for (const s of a) for (const t of b) out.push({ c: mul(s.c, t.c), p: s.p + t.p });
  return out;
}

function combine(terms: Term[]): Term[] {
  const by = new Map<number, Frac>();
  for (const t of terms) {
    const o = by.get(t.p);
    by.set(t.p, o ? frac(o.n * t.c.d + t.c.n * o.d, o.d * t.c.d) : t.c);
  }
  return [...by].filter(([, c]) => c.n !== 0).map(([p, c]) => ({ c, p })).sort((x, y) => y.p - x.p);
}

/** polyTex without sorting or combining, so every product shows. */
function rawTex(terms: Term[]): string {
  return terms.map((t, i) => {
    const one = polyTex([t]);
    if (i === 0) return one;
    return one.startsWith('-') ? ` - ${one.slice(1)}` : ` + ${one}`;
  }).join('');
}

export interface Working {
  lines: string[];
  result: string;
}

/** "(x + 3)(x - 2)", "3(x + 2)", "(2x - 1)^2", "x(x + 4)". Null if it isn't a product of brackets. */
export function expand(text: string): Working | null {
  const s = text.replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/\*/g, '').replace(/[.?!]+$/, '');
  const factors: Term[][] = [];
  const re = /\(([^()]+)\)(?:\^(\d))?|([+-]?\d*x?(?:\^\d)?)/gy;
  let pos = 0;
  let brackets = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m || !m[0]) return null;
    pos = re.lastIndex;
    if (m[1] !== undefined) {
      const f = parsePoly(m[1]);
      if (!f) return null;
      const times = m[2] ? +m[2] : 1;
      if (times < 1 || times > 4) return null;
      for (let i = 0; i < times; i++) factors.push(f);
      brackets += times;
    } else {
      if (m[3] === '-') { factors.push([{ c: frac(-1), p: 0 }]); continue; }
      const f = parsePoly(m[3]);
      if (!f) return null;
      factors.push(f);
    }
  }
  if (!brackets || factors.length < 2 || factors.length > 4) return null;
  const original = s.replace(/([+-])/g, ' $1 ').replace(/\(\s/g, '(').replace(/^ - /, '-').replace(/\^(\d)/g, '^{$1}').trim();
  const lines = [original];
  let acc = factors[0];
  for (let i = 1; i < factors.length; i++) {
    const raw = product(acc, factors[i]);
    const tidy = combine(raw);
    // show every product when it is a real step (more than one term each side)
    if (i === factors.length - 1 && acc.length > 1 && factors[i].length > 1) lines.push(`= ${rawTex(raw)}`);
    acc = tidy;
  }
  const result = polyTex(acc);
  lines.push(`= ${result}`);
  return { lines, result };
}

/** Factorise a quadratic (or take out a common factor). Null if it won't factorise nicely. */
export function factorise(text: string): Working | null {
  const f = parsePoly(text.replace(/[.?!]+$/, ''));
  if (!f || !f.length || f.some((t) => t.c.d !== 1)) return null;
  const deg = Math.max(...f.map((t) => t.p));
  const co = (p: number) => f.find((t) => t.p === p)?.c.n ?? 0;
  const original = polyTex(f);
  // common number factor, and x if there's no constant term
  let k = f.reduce((g, t) => gcd(g, t.c.n), 0);
  if (f[0].c.n < 0) k = -k;
  const xk = Math.min(...f.map((t) => t.p));
  const inner = f.map((t) => ({ c: frac(t.c.n / k), p: t.p - xk }));
  const outside = `${k === 1 ? '' : k === -1 ? '-' : k}${xk === 0 ? '' : xk === 1 ? 'x' : `x^{${xk}}`}`;
  const innerDeg = deg - xk;
  if (innerDeg === 2) {
    const a = inner.find((t) => t.p === 2)?.c.n ?? 0;
    const b = inner.find((t) => t.p === 1)?.c.n ?? 0;
    const c = inner.find((t) => t.p === 0)?.c.n ?? 0;
    const D = b * b - 4 * a * c;
    const r = Math.round(Math.sqrt(Math.max(D, 0)));
    if (D < 0 || r * r !== D) return null;
    // roots p/q: brackets (q x - p); any leftover number goes in front
    const r1 = frac(-b - r, 2 * a);
    const r2 = frac(-b + r, 2 * a);
    const br = (q: Frac) => `(${polyTex([{ c: frac(q.d), p: 1 }, { c: frac(-q.n), p: 0 }])})`;
    const lead = a / (r1.d * r2.d);
    const front = `${outside === '' || outside === '-' ? outside : outside}${lead === 1 ? '' : lead === -1 ? '-' : lead}`;
    const result = D === 0 ? `${front}${br(r1)}^2` : `${front}${br(r1)}${br(r2)}`;
    const lines = [original];
    if (outside) lines.push(`= ${outside}(${polyTex(inner)})`);
    if (a === 1 && D !== 0) lines.push(`\\text{two numbers that multiply to } ${c} \\text{ and add to } ${b}: \\; ${-r1.n}, ${-r2.n}`);
    lines.push(`= ${result}`);
    return { lines, result };
  }
  if (outside && inner.length > 1) {
    const result = `${outside}(${polyTex(inner)})`;
    return { lines: [original, `= ${result}`], result };
  }
  return null;
}
