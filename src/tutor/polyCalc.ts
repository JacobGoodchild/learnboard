import { texToPlain } from '../math/plain';

/**
 * Tiny calculus and algebra for the scripted demo tutor: "differentiate 3x^2 - 4x + 1",
 * "integrate 3/x^2 + √x". Coefficients can be fractions. `parsePoly` reads polynomials only
 * (for the equation solvers); `parsePowers` also reads negative and fractional powers.
 */

export interface Frac { n: number; d: number }
export type Term = { c: Frac; p: number };

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
function frac(n: number, d = 1): Frac {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d) || 1;
  return { n: n / g, d: d / g };
}
const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);

const SUP: Record<string, string> = { '⁻': '-', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

/** Read a polynomial in x. Returns null if it isn't one we can handle. */
export function parsePoly(text: string): Term[] | null {
  return parseTerms(text, false);
}

/** Like parsePoly, but powers may be negative or fractions: 3/x^2, √x, x^(-1/2), 2x^1.5. */
export function parsePowers(text: string): Term[] | null {
  return parseTerms(text, true);
}

/** A power as a fraction (halves, thirds, quarters and sixths are enough here). */
function powFrac(p: number): Frac {
  for (const d of [1, 2, 3, 4, 6]) if (Math.abs(p * d - Math.round(p * d)) < 1e-9) return frac(Math.round(p * d), d);
  return frac(Math.round(p * 12), 12);
}
const tidyPow = (p: number) => Math.round(p * 1e9) / 1e9;

function readPow(t: string): number | null {
  const u = t.replace(/[()]/g, '');
  if (u.includes('/')) {
    const [a, b] = u.split('/').map(Number);
    return b && Number.isFinite(a) ? a / b : null;
  }
  const v = Number(u);
  return Number.isFinite(v) ? v : null;
}

function parseTerms(text: string, general: boolean): Term[] | null {
  // x^{1/3} keeps its grouping as x^(1/3) before the braces go
  if (general) text = text.replace(/\^\{([^{}]*)\}/g, '^($1)');
  let s = text
    .replace(/\$/g, '')
    .replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => '^' + [...m].map((c) => SUP[c]).join(''))
    .replace(/\*\*/g, '^')
    .replace(/[−–]/g, '-')
    .replace(/\\left|\\right|\{|\}/g, '')
    .replace(/with respect to x|w\.?r\.?t\.? x|\bd\s*x\b|\bdx\b/gi, '')
    .replace(/^\s*(?:y|f\(x\))\s*=\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/[.?!]+$/, '');
  if (general) {
    // roots and division by powers of x become powers: √x → x^(1/2), 3/x^2 → 3x^(-2)
    s = s.replace(/\\sqrt|sqrt/g, '√').replace(/√\(?x\)?/g, 'x^(1/2)')
      .replace(/(\d+(?:\.\d+)?)?\/x(?:\^\(?(-?\d+(?:\/\d+)?)\)?)?/g, (_, k: string | undefined, pw: string | undefined) => {
        const v = readPow(pw ?? '1');
        return v === null ? '#' : `${k ?? '1'}x^(${-v})`;
      });
  }
  if (!s || /[^0-9x^+\-./()*]/i.test(s)) return null;
  s = s.replace(/\*/g, '');
  if (/^\((?:[^()]|\([^()]*\))*\)$/.test(s) && !/^\([^()]*\)\^/.test(s)) s = s.slice(1, -1);
  if (general ? /\((?!-?[\d.]+(?:\/\d+)?\))/.test(s.replace(/\^\(-?[\d.]+(?:\/\d+)?\)/g, '^0')) : /[()]/.test(s)) return null;
  const terms: Term[] = [];
  const re = general
    ? /([+-]?)(\d+(?:\.\d+)?(?:\/\d+)?)?(x(?:\^(\(-?\d+(?:\.\d+)?(?:\/\d+)?\)|-?\d+(?:\.\d+)?))?)?(?:\/(\d+))?/gy
    : /([+-]?)(\d+(?:\.\d+)?(?:\/\d+)?)?(x(?:\^(\d+))?)?(?:\/(\d+))?/gy;
  let pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m || m[0] === '' || (!m[2] && !m[3])) return null;
    pos = re.lastIndex;
    let c: Frac;
    if (!m[2]) c = frac(1);
    else if (m[2].includes('/')) { const [a, b] = m[2].split('/').map(Number); if (!b) return null; c = frac(a, b); }
    else if (m[2].includes('.')) { const k = 10 ** m[2].split('.')[1].length; c = frac(Math.round(+m[2] * k), k); }
    else c = frac(+m[2]);
    if (m[5]) {
      // x/2, 3x^2/4: only after an x term, never 3/4/5
      if (!m[3] || m[2]?.includes('/') || !+m[5]) return null;
      c = frac(c.n, c.d * +m[5]);
    }
    if (m[1] === '-') c = frac(-c.n, c.d);
    const p = m[3] ? (m[4] ? readPow(m[4]) : 1) : 0;
    if (p === null || Math.abs(p) > 20) return null;
    terms.push({ c, p });
    // after the first term every term needs a sign
    if (pos < s.length && !/[+-]/.test(s[pos])) return null;
  }
  return combine(terms);
}

function combine(terms: Term[]): Term[] {
  const by = new Map<number, Frac>();
  for (const t of terms) {
    const o = by.get(t.p);
    by.set(t.p, o ? frac(o.n * t.c.d + t.c.n * o.d, o.d * t.c.d) : t.c);
  }
  return [...by].filter(([, c]) => c.n !== 0).map(([p, c]) => ({ c, p })).sort((a, b) => b.p - a.p);
}

export const derivative = (t: Term[]) => combine(t.filter((x) => x.p !== 0).map((x) => ({ c: mul(x.c, powFrac(x.p)), p: tidyPow(x.p - 1) })));
/** Integrates every term except x^(-1) (that one is ln|x|: see integralTex). */
export const antiderivative = (t: Term[]) =>
  combine(t.filter((x) => x.p !== -1).map((x) => {
    const q = powFrac(x.p + 1);
    return { c: mul(x.c, frac(q.d, q.n)), p: tidyPow(x.p + 1) };
  }));

function coefTex(c: Frac): string {
  const n = Math.abs(c.n);
  const body = c.d !== 1 ? `\\frac{${n}}{${c.d}}` : n === 1 ? '' : String(n);
  return (c.n < 0 ? '-' : '') + body;
}

/** The integral of some terms as LaTeX, without "+ c": x^(-1) terms become ln|x|. */
export function integralTex(t: Term[]): string {
  const ln = t.find((x) => x.p === -1);
  const rest = polyTex(antiderivative(t));
  if (!ln) return rest;
  const lnTex = `${coefTex(ln.c)}\\ln|x|`;
  if (rest === '0') return lnTex;
  return lnTex.startsWith('-') ? `${rest} - ${lnTex.slice(1)}` : `${rest} + ${lnTex}`;
}

function powTex(p: number): string {
  if (Number.isInteger(p)) return String(p);
  const f = powFrac(p);
  return `${f.n < 0 ? '-' : ''}\\frac{${Math.abs(f.n)}}{${f.d}}`;
}

/** LaTeX for a polynomial, with fractions as \frac. */
export function polyTex(terms: Term[]): string {
  if (!terms.length) return '0';
  return terms
    .map(({ c, p }, i) => {
      const neg = c.n < 0;
      const n = Math.abs(c.n);
      const sign = neg ? (i ? ' - ' : '-') : i ? ' + ' : '';
      const pow = p === 0 ? '' : p === 1 ? 'x' : `x^{${powTex(p)}}`;
      const coef = c.d !== 1 ? `\\frac{${n}}{${c.d}}` : n === 1 && p ? '' : String(n);
      return sign + coef + pow;
    })
    .join('');
}

/** One line of working per term, e.g. "3x^{2} \to 6x". */
export function steps(terms: Term[], op: 'd' | 'i'): string[] {
  return terms.map((t) => {
    const out = op === 'd' ? polyTex(derivative([t])) : integralTex([t]);
    return `${polyTex([t])} \\;\\to\\; ${out}`;
  });
}

/* ---------------- solving linear and quadratic equations ---------------- */

const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

function fracTex(n: number, d = 1): string {
  const f = frac(n, d);
  if (f.d === 1) return String(f.n);
  return `${f.n < 0 ? '-' : ''}\\frac{${Math.abs(f.n)}}{${f.d}}`;
}

function fracSaid(n: number, d = 1): string {
  const f = frac(n, d);
  return f.d === 1 ? String(f.n) : `${f.n}/${f.d}`;
}

const sf = (v: number) => String(Number(v.toPrecision(4)));

export interface Solution {
  lines: string[];
  /** Plain words, e.g. "x = 2 or x = 3". */
  answer: string;
  /** The answer as LaTeX, for speaking and showing (not for 'none'). */
  tex?: string;
  how: 'linear' | 'factorise' | 'formula' | 'none' | 'repeated' | 'simultaneous' | 'parallel';
  /** For quadratics: the curve to plot, e.g. "y = x^2 - 5x + 6" (the roots are where it crosses the x axis). */
  plot?: string;
  /** What to say first, when the usual words for `how` don't fit. */
  intro?: string;
}

/** Strip the words around an equation: "solve the equation 2x + 3 = 7 for x." */
export function cleanSolve(text: string): string {
  return text
    .replace(/^\s*(please\s+)?(solve|find x( in| if| when)?)\s*/i, '')
    .replace(/^(the\s+)?(simultaneous\s+)?(equations?|quadratic|pair)?\s*:?\s*/i, '')
    .replace(/^for\s+[xy](\s+and\s+y)?\s*[:,]?\s*/i, '')
    .replace(/\s*(for\s+[xy](\s+and\s+y)?)?[.?!]*\s*$/i, '');
}

/** Solve a linear or quadratic equation in x, showing the steps. Null if it isn't one. */
export function solveEquation(text: string): Solution | null {
  const sides = cleanSolve(text).split('=');
  if (sides.length > 2 || !sides[0].trim()) return null;
  const L = parsePoly(sides[0]);
  const R = sides.length === 2 ? parsePoly(sides[1]) : [];
  if (!L || !R) return null;
  return solveSides(L, R);
}

/** Solve L = R (already read as terms). `before` lines go first, such as the equation with its brackets. */
export function solveSides(L: Term[], R: Term[], before: string[] = []): Solution | null {
  let P = combine([...L, ...R.map((t) => ({ c: frac(-t.c.n, t.c.d), p: t.p }))]);
  const deg = Math.max(-1, ...P.map((t) => t.p));
  if (deg < 1 || deg > 2) return null;
  // whole-number coefficients and a positive leading term
  const den = P.reduce((m, t) => lcm(m, t.c.d), 1);
  const lead = P[0].c.n < 0 ? -1 : 1;
  P = P.map((t) => ({ c: frac((lead * t.c.n * den) / t.c.d), p: t.p }));
  const co = (p: number) => P.find((t) => t.p === p)?.c.n ?? 0;
  const original = `${polyTex(L)} = ${polyTex(R)}`;
  const lines = [...before, original];
  if (deg === 1) {
    const a = co(1);
    const b = co(0);
    const step = `${polyTex([{ c: frac(a), p: 1 }])} = ${-b}`;
    if (step !== original) lines.push(step);
    const fin = `x = ${fracTex(-b, a)}`;
    if (lines.at(-1) !== fin) lines.push(fin);
    return { lines, answer: `x = ${fracSaid(-b, a)}`, tex: lines.at(-1), how: 'linear' };
  }
  const a = co(2);
  const b = co(1);
  const c = co(0);
  const zero = `${polyTex(P)} = 0`;
  if (zero !== original) lines.push(zero);
  const plot = `y = ${polyTex(P).replace(/[{}]/g, '')}`;
  const D = b * b - 4 * a * c;
  if (D < 0) {
    lines.push(`b^2 - 4ac = ${D} < 0`);
    return { lines, answer: 'no real solutions', how: 'none', plot };
  }
  const s = Math.round(Math.sqrt(D));
  if (s * s === D) {
    // rational roots: factorise
    // smaller root first (a is positive here)
    const r1 = frac(-b - s, 2 * a);
    const r2 = frac(-b + s, 2 * a);
    const bracket = (r: Frac) => {
      // (d x - n) for root n/d
      if (r.n === 0) return 'x';
      const lin = polyTex([{ c: frac(r.d), p: 1 }, { c: frac(-r.n), p: 0 }]);
      return `(${lin})`;
    };
    const push = (line: string) => { if (lines.at(-1) !== line) lines.push(line); };
    const k = a / (r1.d * r2.d);
    const kTex = k === 1 ? '' : k === -1 ? '-' : String(k);
    if (D === 0) {
      push(r1.n === 0 ? `${kTex}x^{2} = 0` : `${kTex}${bracket(r1)}^2 = 0`);
      push(`x = ${fracTex(r1.n, r1.d)}`);
      return { lines, answer: `x = ${fracSaid(r1.n, r1.d)} (a repeated root)`, tex: lines.at(-1), how: 'repeated', plot };
    }
    // x(x - 3) reads better than (x + 3)x
    const brs = r2.n === 0 ? bracket(r2) + bracket(r1) : bracket(r1) + bracket(r2);
    lines.push(`${kTex}${brs} = 0`, `x = ${fracTex(r1.n, r1.d)} \\ \\text{or}\\ x = ${fracTex(r2.n, r2.d)}`);
    return { lines, answer: `x = ${fracSaid(r1.n, r1.d)} or x = ${fracSaid(r2.n, r2.d)}`, tex: lines.at(-1), how: 'factorise', plot };
  }
  lines.push(`x = \\frac{${-b} \\pm \\sqrt{${D}}}{${2 * a}}`);
  // exact form: pull square factors out of the root, then cancel, e.g. (2 ± √8)/2 = 1 ± √2
  let k = 1;
  let m = D;
  for (let f = 2; f * f <= m; f++) while (m % (f * f) === 0) { m /= f * f; k *= f; }
  const g = gcd(gcd(Math.abs(b), k), 2 * a);
  const [p, q, r] = [-b / g, k / g, (2 * a) / g];
  const root = `${q === 1 ? '' : q}\\sqrt{${m}}`;
  const exact = r === 1 ? `${p ? `${p} \\pm ` : '\\pm '}${root}` : `\\frac{${p ? `${p} \\pm ` : '\\pm '}${root}}{${r}}`;
  const exactSaid = (r === 1 ? `${p ? `${p} ± ` : '±'}` : `(${p ? `${p} ± ` : '±'}`) + `${q === 1 ? '' : q}√${m}` + (r === 1 ? '' : `)/${r}`);
  if (k > 1 || g > 1) lines.push(`x = ${exact}`);
  const x1 = (-b - Math.sqrt(D)) / (2 * a);
  const x2 = (-b + Math.sqrt(D)) / (2 * a);
  lines.push(`x \\approx ${sf(x1)} \\ \\text{or}\\ x \\approx ${sf(x2)}`);
  return { lines, answer: `x = ${exactSaid}, which is about ${sf(x1)} or ${sf(x2)}`, tex: `x = ${exact}`, how: 'formula', plot };
}

/** For an unsolved linear or quadratic equation, its exact solution (small models slip on arithmetic). */
/** Board LaTeX as plain maths the solvers can read ("x² - 5x + 6 = 0"). */
export function plainFromTex(latex: string): string {
  return texToPlain(latex.replace(/\\(text|mathrm)\{[^}]*\}/g, ' ').replace(/\\q?quad/g, ' '));
}

export function equationFacts(latex: string): string | undefined {
  const plain = plainFromTex(latex);
  if (!plain.includes('=') || /^\s*x\s*=|=\s*x\s*$/.test(plain)) return undefined;
  const sol = solveEquation(plain);
  return sol ? sol.answer : undefined;
}
