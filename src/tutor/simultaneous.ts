/**
 * Two linear equations in x and y, solved by elimination with the working shown, the way it is
 * taught: label the equations, scale them so one letter matches, subtract, then substitute back.
 */

import type { Solution } from './polyCalc';

type Lin = { x: number; y: number; c: number }; // x·X + y·Y = c

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a: number, b: number) => (a && b ? Math.abs((a / gcd(a, b)) * b) : 0);

/** Read "3x - 2y = 7" (either side may hold any terms). Whole-number coefficients only. */
function parseLinear(text: string): Lin | null {
  const s = text.replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/\*/g, '');
  const sides = s.split('=');
  if (sides.length !== 2 || !sides[0] || !sides[1]) return null;
  const out: Lin = { x: 0, y: 0, c: 0 };
  for (const [k, side] of sides.entries()) {
    const sign = k === 0 ? 1 : -1;
    const re = /([+-]?)(\d*)([xy]?)/gy;
    let pos = 0;
    while (pos < side.length) {
      re.lastIndex = pos;
      const m = re.exec(side);
      if (!m || !m[0] || (!m[2] && !m[3])) return null;
      pos = re.lastIndex;
      const n = (m[1] === '-' ? -1 : 1) * (m[2] ? +m[2] : 1);
      if (m[3] === 'x') out.x += sign * n;
      else if (m[3] === 'y') out.y += sign * n;
      else out.c -= sign * n;
      if (pos < side.length && !/[+-]/.test(side[pos])) return null;
    }
  }
  return out;
}

function linTex(e: Lin): string {
  const term = (n: number, v: string, first: boolean) => {
    if (!n) return '';
    const sign = n < 0 ? (first ? '-' : ' - ') : first ? '' : ' + ';
    const m = Math.abs(n);
    return sign + (m === 1 ? '' : m) + v;
  };
  const left = (term(e.x, 'x', true) + term(e.y, 'y', !e.x)) || '0';
  return `${left} = ${e.c}`;
}

function numTex(n: number, d: number): string {
  const g = gcd(n, d) || 1;
  let [p, q] = [n / g, d / g];
  if (q < 0) [p, q] = [-p, -q];
  return q === 1 ? String(p) : `${p < 0 ? '-' : ''}\\frac{${Math.abs(p)}}{${q}}`;
}
function numSaid(n: number, d: number): string {
  const g = gcd(n, d) || 1;
  let [p, q] = [n / g, d / g];
  if (q < 0) [p, q] = [-p, -q];
  return q === 1 ? String(p) : `${p}/${q}`;
}

/** "solve 2x + y = 7 and x - y = 2" (also "," or ";" between them). Null if it isn't that. */
export function solveSimultaneous(text: string): Solution | null {
  const body = text.toLowerCase().replace(/^\s*(please\s+)?solve\s*/, '').replace(/[.?!]+\s*$/, '');
  const parts = body.split(/\s*(?:,|;|\band\b|&)\s*/).filter(Boolean);
  if (parts.length !== 2) return null;
  const e1 = parseLinear(parts[0]);
  const e2 = parseLinear(parts[1]);
  if (!e1 || !e2 || !(e1.y || e2.y) || !(e1.x || e2.x)) return null;
  const det = e1.x * e2.y - e2.x * e1.y;
  const lines = [`${linTex(e1)} \\quad (1)`, `${linTex(e2)} \\quad (2)`];
  if (!det) {
    lines.push('\\text{These lines are parallel (or the same line)}');
    return { lines, answer: 'no single solution: the lines are parallel or the same', how: 'parallel' };
  }
  // eliminate y if both equations have it, else x
  const elimY = !!(e1.y && e2.y);
  const k1 = elimY ? e1.y : e1.x;
  const k2 = elimY ? e2.y : e2.x;
  let a = e1;
  let b = e2;
  if (k1 && k2) {
    // scale so the letter has the same size in both, then add if the signs differ, else subtract
    const L = lcm(k1, k2);
    const m1 = L / Math.abs(k1);
    const m2 = L / Math.abs(k2);
    a = { x: e1.x * m1, y: e1.y * m1, c: e1.c * m1 };
    b = { x: e2.x * m2, y: e2.y * m2, c: e2.c * m2 };
    if (m1 !== 1) lines.push(`(1) \\times ${m1}: \\; ${linTex(a)} \\quad (3)`);
    if (m2 !== 1) lines.push(`(2) \\times ${m2}: \\; ${linTex(b)} \\quad (4)`);
    const add = Math.sign(k1) !== Math.sign(k2);
    const d: Lin = add ? { x: a.x + b.x, y: a.y + b.y, c: a.c + b.c } : { x: a.x - b.x, y: a.y - b.y, c: a.c - b.c };
    const la = m1 !== 1 ? '(3)' : '(1)';
    const lb = m2 !== 1 ? '(4)' : '(2)';
    lines.push(`${la} ${add ? '+' : '-'} ${lb}: \\; ${linTex(d)}`);
  }
  // the exact answer, by Cramer's rule (the working above leads here)
  const xn = e1.c * e2.y - e2.c * e1.y;
  const yn = e1.x * e2.c - e2.x * e1.c;
  const first = elimY ? `x = ${numTex(xn, det)}` : `y = ${numTex(yn, det)}`;
  const second = elimY ? `y = ${numTex(yn, det)}` : `x = ${numTex(xn, det)}`;
  lines.push(first);
  // substitute into an equation that still has the other letter in it
  const into = (elimY ? e1.y : e1.x) ? '(1)' : '(2)';
  lines.push(`\\text{Substitute into ${into}: } ${second}`);
  const tex = `x = ${numTex(xn, det)}, \\; y = ${numTex(yn, det)}`;
  lines.push(tex);
  return { lines, answer: `x = ${numSaid(xn, det)}, y = ${numSaid(yn, det)}`, tex, how: 'simultaneous' };
}
