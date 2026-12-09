/**
 * Tiny polynomial calculus for the scripted demo tutor: "differentiate 3x^2 - 4x + 1"
 * or "integrate x^3 + 2". Whole-number powers only; coefficients can be fractions.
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

const SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

/** Read a polynomial in x. Returns null if it isn't one we can handle. */
export function parsePoly(text: string): Term[] | null {
  let s = text
    .replace(/\$/g, '')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => '^' + [...m].map((c) => SUP[c]).join(''))
    .replace(/\*\*/g, '^')
    .replace(/[−–]/g, '-')
    .replace(/\\left|\\right|\{|\}/g, '')
    .replace(/with respect to x|w\.?r\.?t\.? x|\bd\s*x\b|\bdx\b/gi, '')
    .replace(/^\s*(?:y|f\(x\))\s*=\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/[.?!]+$/, '');
  if (!s || /[^0-9x^+\-./()*]/i.test(s)) return null;
  s = s.replace(/\*/g, '');
  if (/^\(.*\)$/.test(s)) s = s.slice(1, -1);
  if (/[()]/.test(s)) return null;
  const terms: Term[] = [];
  const re = /([+-]?)(\d+(?:\.\d+)?(?:\/\d+)?)?(x(?:\^(\d+))?)?/gy;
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
    if (m[1] === '-') c = frac(-c.n, c.d);
    const p = m[3] ? (m[4] ? +m[4] : 1) : 0;
    if (p > 20) return null;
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

export const derivative = (t: Term[]) => combine(t.filter((x) => x.p > 0).map((x) => ({ c: mul(x.c, frac(x.p)), p: x.p - 1 })));
export const antiderivative = (t: Term[]) => combine(t.map((x) => ({ c: mul(x.c, frac(1, x.p + 1)), p: x.p + 1 })));

/** LaTeX for a polynomial, with fractions as \frac. */
export function polyTex(terms: Term[]): string {
  if (!terms.length) return '0';
  return terms
    .map(({ c, p }, i) => {
      const neg = c.n < 0;
      const n = Math.abs(c.n);
      const sign = neg ? (i ? ' - ' : '-') : i ? ' + ' : '';
      const pow = p === 0 ? '' : p === 1 ? 'x' : `x^{${p}}`;
      const coef = c.d !== 1 ? `\\frac{${n}}{${c.d}}` : n === 1 && p ? '' : String(n);
      return sign + coef + pow;
    })
    .join('');
}

/** One line of working per term, e.g. "3x^{2} \to 6x". */
export function steps(terms: Term[], op: 'd' | 'i'): string[] {
  return terms.map((t) => {
    const out = op === 'd' ? derivative([t]) : antiderivative([t]);
    return `${polyTex([t])} \\;\\to\\; ${polyTex(out)}`;
  });
}
