import { compile } from '../math/expr';

/**
 * Practice questions that need no AI: generated with nice numbers, with a hint, a worked
 * solution, and automatic marking of typed or handwritten answers.
 */

export type Verdict = 'right' | 'partly' | 'wrong' | 'unclear';

export interface Question {
  topic: TopicId;
  /** What the tutor says when setting it. */
  say: string;
  /** What goes on the board. */
  latex: string;
  hint: string;
  /** Worked solution, one board line each. */
  solution: string[];
  /** The answer as a chat line, with $...$ maths (spoken via the maths reader). */
  answerSaid: string;
  check(answer: string): Verdict;
}

export type TopicId = 'quadratic' | 'differentiate' | 'integrate' | 'simultaneous' | 'turning' | 'suvat';

export const TOPICS: { id: TopicId; name: string; words: RegExp }[] = [
  { id: 'quadratic', name: 'Solving quadratics', words: /quadratic|factoris/ },
  { id: 'differentiate', name: 'Differentiation', words: /differentiat|derivative|dy\/dx|gradient/ },
  { id: 'integrate', name: 'Integration', words: /integra|area under/ },
  { id: 'simultaneous', name: 'Simultaneous equations', words: /simultaneous/ },
  { id: 'turning', name: 'Turning points', words: /turning|stationary|vertex|minimum|maximum/ },
  { id: 'suvat', name: 'Motion (SUVAT)', words: /suvat|motion|velocity|accelerat|mechanics|kinematic/ },
];

export function topicFromText(text: string): TopicId | null {
  const t = text.toLowerCase();
  return TOPICS.find((x) => x.words.test(t))?.id ?? null;
}

type Rnd = () => number;
const int = (rnd: Rnd, lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const nonZero = (rnd: Rnd, lo: number, hi: number) => {
  for (;;) {
    const v = int(rnd, lo, hi);
    if (v) return v;
  }
};

/* ---------------- writing polynomials nicely ---------------- */

/** a x^n terms → "3x^2 - x + 4" */
export function poly(terms: [number, number][], v = 'x'): string {
  const parts = terms
    .filter(([a]) => a !== 0)
    .sort((p, q) => q[1] - p[1])
    .map(([a, n], i) => {
      const sign = a < 0 ? (i ? ' - ' : '-') : i ? ' + ' : '';
      const m = Math.abs(a);
      const coef = n === 0 ? String(m) : m === 1 ? '' : String(m);
      const pow = n === 0 ? '' : n === 1 ? v : `${v}^{${n}}`;
      return sign + coef + pow;
    });
  return parts.join('') || '0';
}

/* ---------------- reading answers ---------------- */

/** Make typed or handwritten maths easier to read: fractions, unicode minus, spacing. */
function tidy(answer: string): string {
  let s = answer.replace(/\$/g, '').replace(/\\left|\\right|\\[,;! ]/g, ' ');
  s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)');
  return s.replace(/[−–]/g, '-').replace(/\\text\{([^}]*)\}/g, ' $1 ').replace(/\s+/g, ' ').trim();
}

function num(s: string): number {
  const t = s.replace(/[()\s]/g, '');
  const f = /^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(t);
  if (f) return parseFloat(f[1]) / parseFloat(f[2]);
  return parseFloat(t);
}

const NUM = String.raw`-?\(?-?\d+(?:\.\d+)?\)?(?:\/\(?\d+(?:\.\d+)?\)?)?`;

/** Values given as "x = 3" (any letter), in order. */
export function assignments(answer: string): { name: string; value: number }[] {
  const s = tidy(answer);
  const out: { name: string; value: number }[] = [];
  const re = new RegExp(String.raw`\b([a-zA-Z])\s*=\s*(${NUM})`, 'g');
  for (const m of s.matchAll(re)) out.push({ name: m[1].toLowerCase(), value: num(m[2].replace(/\s/g, '')) });
  return out;
}

/** Every number in the answer, in order. */
export function numbers(answer: string): number[] {
  const s = tidy(answer);
  return [...s.matchAll(new RegExp(NUM, 'g'))].map((m) => num(m[0]));
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)) + 0.005;

/** Check a set of numeric answers (order doesn't matter). */
function checkSet(answer: string, expected: number[], letter?: string): Verdict {
  let given = assignments(answer)
    .filter((a) => !letter || a.name === letter)
    .map((a) => a.value);
  if (!given.length) given = numbers(answer);
  if (!given.length) return 'unclear';
  const want = [...expected];
  let hits = 0;
  for (const g of given) {
    const k = want.findIndex((w) => close(g, w));
    if (k >= 0) {
      hits++;
      want.splice(k, 1);
    }
  }
  if (!want.length) return 'right';
  return hits ? 'partly' : 'wrong';
}

/** Check named values like x and y (falls back to order if no names are given). */
function checkNamed(answer: string, expected: Record<string, number>): Verdict {
  const names = Object.keys(expected);
  const given = assignments(answer).filter((a) => names.includes(a.name));
  let pairs: [number, number][];
  if (given.length) pairs = given.map((g) => [g.value, expected[g.name]]);
  else {
    const ns = numbers(answer);
    if (!ns.length) return 'unclear';
    pairs = names.map((n, i) => [ns[i] ?? NaN, expected[n]]);
  }
  const hits = pairs.filter(([g, w]) => close(g, w)).length;
  if (hits === names.length && pairs.length >= names.length) return 'right';
  return hits ? 'partly' : 'wrong';
}

/** Check an expression in x by comparing values at a few points. */
function checkExpression(answer: string, expected: (x: number) => number): Verdict {
  let s = tidy(answer);
  // keep what follows the last "=", e.g. "dy/dx = 6x + 2"
  if (s.includes('=')) s = s.slice(s.lastIndexOf('=') + 1);
  s = s.replace(/^\s*(dy\/dx|f'\(x\)|y')\s*/i, '');
  if (!/\d|x/.test(s)) return 'unclear';
  let f: (x: number) => number;
  try {
    f = compile(s);
  } catch {
    return 'unclear';
  }
  const xs = [-1.7, -0.6, 0.4, 1.3, 2.9];
  const ok = xs.every((x) => close(f(x), expected(x)));
  return ok ? 'right' : 'wrong';
}

/* ---------------- the question makers ---------------- */

const MAKERS: Record<TopicId, (rnd: Rnd) => Question> = {
  quadratic(rnd) {
    const r1 = nonZero(rnd, -9, 9);
    let r2 = nonZero(rnd, -9, 9);
    while (r2 === r1 || r2 === -r1) r2 = nonZero(rnd, -9, 9);
    const b = -(r1 + r2);
    const c = r1 * r2;
    const eq = `${poly([[1, 2], [b, 1], [c, 0]])} = 0`;
    const factor = (r: number) => (r > 0 ? `(x - ${r})` : `(x + ${-r})`);
    return {
      topic: 'quadratic',
      say: 'Solve this quadratic. Give both values of x.',
      latex: `\\text{Solve } ${eq}`,
      hint: `Find two numbers that multiply to ${c} and add to ${b}.`,
      solution: [eq, `${factor(r1)}${factor(r2)} = 0`, `x = ${r1} \\ \\text{or}\\ x = ${r2}`],
      answerSaid: `$x = ${r1}$ or $x = ${r2}$`,
      check: (a) => checkSet(a, [r1, r2], 'x'),
    };
  },

  differentiate(rnd) {
    const n1 = int(rnd, 2, 4);
    const a1 = nonZero(rnd, -5, 6);
    const a2 = nonZero(rnd, -7, 7);
    const c = int(rnd, -9, 9);
    const f = poly([[a1, n1], [a2, 1], [c, 0]]);
    const d = poly([[a1 * n1, n1 - 1], [a2, 0]]);
    return {
      topic: 'differentiate',
      say: 'Differentiate this with respect to x.',
      latex: `y = ${f} \\qquad \\frac{dy}{dx} = \\;?`,
      hint: 'For each term, multiply by the power, then take one off the power. A number on its own disappears.',
      solution: [`y = ${f}`, `\\frac{dy}{dx} = ${d}`],
      answerSaid: `$\\frac{dy}{dx} = ${d}$`,
      check: (a) => checkExpression(a, (x) => a1 * n1 * x ** (n1 - 1) + a2),
    };
  },

  integrate(rnd) {
    // ∫_0^k (a x + b) dx = a k²/2 + b k, keep it whole
    const k = int(rnd, 1, 4);
    let a = nonZero(rnd, -4, 6);
    if ((a * k * k) % 2) a *= 2;
    const b = int(rnd, -5, 8);
    const value = (a * k * k) / 2 + b * k;
    const integrand = poly([[a, 1], [b, 0]]);
    const half = a % 2 === 0 ? poly([[a / 2, 2]]) : `${a < 0 ? '-' : ''}\\frac{${Math.abs(a)}}{2}x^{2}`;
    const anti = half + (b ? (b < 0 ? ` - ${b === -1 ? '' : -b}x` : ` + ${b === 1 ? '' : b}x`) : '');
    return {
      topic: 'integrate',
      say: 'Work out this definite integral.',
      latex: `\\int_0^{${k}} \\left(${integrand}\\right)\\,dx`,
      hint: 'Integrate each term: add one to the power and divide by the new power. Then put in the top limit and take away the bottom limit.',
      solution: [`\\left[${anti}\\right]_0^{${k}}`, `= ${value}`],
      answerSaid: `$${value}$`,
      check: (ans) => checkSet(ans, [value]),
    };
  },

  simultaneous(rnd) {
    const x = int(rnd, -6, 8);
    const y = int(rnd, -6, 8);
    let a: number, b: number, d: number, e: number;
    do {
      a = nonZero(rnd, -4, 5);
      b = nonZero(rnd, -4, 5);
      d = nonZero(rnd, -4, 5);
      e = nonZero(rnd, -4, 5);
    } while (a * e - b * d === 0);
    const lhs = (p: number, q: number) => poly([[p, 1]], 'x') + (q < 0 ? ` - ${q === -1 ? '' : -q}y` : ` + ${q === 1 ? '' : q}y`);
    const l1 = `${lhs(a, b)} = ${a * x + b * y}`;
    const l2 = `${lhs(d, e)} = ${d * x + e * y}`;
    return {
      topic: 'simultaneous',
      say: 'Solve these simultaneous equations. Give x and y.',
      latex: `\\begin{aligned} ${l1} \\\\ ${l2} \\end{aligned}`,
      hint: 'Multiply one or both equations so that the x terms (or the y terms) match, then add or subtract to get rid of them.',
      solution: [l1, l2, `x = ${x}, \\quad y = ${y}`],
      answerSaid: `$x = ${x}$ and $y = ${y}$`,
      check: (ans) => checkNamed(ans, { x, y }),
    };
  },

  turning(rnd) {
    const p = int(rnd, -5, 5); // vertex x
    const q = int(rnd, -9, 9); // vertex y
    const eq = poly([[1, 2], [-2 * p, 1], [p * p + q, 0]]);
    const sq = p === 0 ? 'x^2' : `(x ${p > 0 ? '-' : '+'} ${Math.abs(p)})^2`;
    return {
      topic: 'turning',
      say: 'Find the coordinates of the turning point of this curve.',
      latex: `y = ${eq}`,
      hint: 'Complete the square, or differentiate and set the gradient to zero.',
      solution: [`y = ${sq} ${q < 0 ? '-' : '+'} ${Math.abs(q)}`, `\\text{Turning point } (${p}, ${q})`],
      answerSaid: `$(${p}, ${q})$`,
      check: (ans) => {
        const named = assignments(ans);
        if (named.some((n) => n.name === 'x' || n.name === 'y')) return checkNamed(ans, { x: p, y: q });
        const ns = numbers(ans.replace(/x\^\{?2\}?|\^2/g, ''));
        if (ns.length < 2) return ns.length ? 'partly' : 'unclear';
        const [gx, gy] = ns.slice(-2);
        const hits = (close(gx, p) ? 1 : 0) + (close(gy, q) ? 1 : 0);
        return hits === 2 ? 'right' : hits ? 'partly' : 'wrong';
      },
    };
  },

  suvat(rnd) {
    const u = int(rnd, 0, 12);
    const a = nonZero(rnd, 1, 5) * (rnd() < 0.25 ? -1 : 1);
    const t = int(rnd, 2, 8);
    const askV = rnd() < 0.5;
    const v = u + a * t;
    const s = u * t + (a * t * t) / 2;
    const value = askV ? v : s;
    return {
      topic: 'suvat',
      say: askV
        ? `A particle starts at ${u} metres per second and accelerates at ${a} metres per second squared for ${t} seconds. Find its final speed.`
        : `A particle starts at ${u} metres per second and accelerates at ${a} metres per second squared for ${t} seconds. How far does it travel?`,
      latex: `u = ${u}\\,\\text{m s}^{-1},\\ a = ${a}\\,\\text{m s}^{-2},\\ t = ${t}\\,\\text{s}. \\quad ${askV ? 'v' : 's'} = \\;?`,
      hint: askV ? 'Use v equals u plus a t.' : 'Use s equals u t plus a half a t squared.',
      solution: askV ? [`v = u + at`, `v = ${u} + (${a})(${t}) = ${v}\\,\\text{m s}^{-1}`] : [`s = ut + \\tfrac{1}{2}at^2`, `s = (${u})(${t}) + \\tfrac{1}{2}(${a})(${t})^2 = ${s}\\,\\text{m}`],
      answerSaid: askV ? `${v} metres per second` : `${s} metres`,
      check: (ans) => {
        // the last number written is the answer; drop unit powers like s^{-1} first
        const ns = numbers(ans.replace(/\^\{?-?[0-9]\}?/g, ''));
        if (!ns.length) return 'unclear';
        return close(ns[ns.length - 1], value) ? 'right' : 'wrong';
      },
    };
  },
};

export function makeQuestion(topic?: TopicId | null, rnd: Rnd = Math.random): Question {
  const id = topic ?? TOPICS[Math.floor(rnd() * TOPICS.length)].id;
  return MAKERS[id](rnd);
}
