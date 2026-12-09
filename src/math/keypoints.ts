/**
 * Key points of graphs, found numerically: where curves cross the axes, their turning points, and
 * where two curves meet. Used to mark and label them on a graph.
 */

export type Fn = (x: number) => number;

export interface KeyPoint {
  x: number;
  y: number;
  /** What the point is. A point can be several things at once (e.g. a root that is also a turning point). */
  kinds: ('root' | 'y-intercept' | 'turning' | 'intersection')[];
}

const ok = (v: number) => Number.isFinite(v);

/** Refine a sign change of g between a and b. */
function bisect(g: Fn, a: number, b: number): number {
  let ga = g(a);
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    const gm = g(m);
    if (!ok(gm)) return NaN;
    if (gm === 0) return m;
    if (Math.sign(gm) === Math.sign(ga)) {
      a = m;
      ga = gm;
    } else b = m;
  }
  return (a + b) / 2;
}

/**
 * Zeros of g on [lo, hi]. A sign change only counts if g is small there, so the jump of 1/x or
 * tan x across an asymptote isn't taken for a zero.
 */
export function zeros(g: Fn, lo: number, hi: number, n = 1200, scale = 1): number[] {
  const out: number[] = [];
  const dx = (hi - lo) / n;
  let x0 = lo;
  let g0 = g(x0);
  for (let k = 1; k <= n; k++) {
    const x1 = lo + k * dx;
    const g1 = g(x1);
    if (ok(g0) && ok(g1)) {
      if (g0 === 0) out.push(x0);
      else if (Math.sign(g0) !== Math.sign(g1) && g1 !== 0) {
        const r = bisect(g, x0, x1);
        if (ok(r) && Math.abs(g(r)) < 1e-6 * Math.max(1, scale)) out.push(r);
      }
    }
    x0 = x1;
    g0 = g1;
  }
  if (ok(g0) && g0 === 0) out.push(x0);
  return out;
}

/** Turning points of f on [lo, hi]: where its slope changes sign. */
export function turningPoints(f: Fn, lo: number, hi: number): number[] {
  const h = (hi - lo) * 1e-5;
  const slope: Fn = (x) => (f(x + h) - f(x - h)) / (2 * h);
  const span = hi - lo;
  return zeros(slope, lo + span * 1e-4, hi - span * 1e-4, 1200, 1e6).filter((x) => {
    // a real smooth turn: the curve is finite and nearby values are close (not a pole)
    const y = f(x);
    const d = span / 1000;
    return ok(y) && Math.abs(f(x - d) - y) < span && Math.abs(f(x + d) - y) < span;
  });
}

/** Round for display: whole numbers stay whole, otherwise 2 decimal places. */
export function nice(v: number): string {
  // whole numbers and short exact decimals (like -3.125) in full, anything else to 2 d.p.
  const exact = [0, 1, 2, 3].find((d) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6 * 10 ** d);
  const d = exact ?? 2;
  const r = Math.sign(v) * Math.round(Math.abs(v) * 10 ** d) / 10 ** d;
  return (Object.is(r, -0) ? 0 : r).toString().replace('-', '−');
}

/**
 * All the key points of some curves y = f(x), for x in [xMin, xMax], keeping only those with y in
 * [yMin, yMax]. Close duplicates are merged. At most `limit` points per kind per curve.
 */
export function keyPoints(fns: Fn[], view: { xMin: number; xMax: number; yMin: number; yMax: number }, limit = 8): KeyPoint[] {
  const { xMin, xMax, yMin, yMax } = view;
  const pts: KeyPoint[] = [];
  const tolX = (xMax - xMin) / 300;
  const tolY = (yMax - yMin) / 300;
  const add = (x: number, y: number, kind: KeyPoint['kinds'][number]) => {
    if (!ok(x) || !ok(y) || y < yMin - 1e-9 || y > yMax + 1e-9 || x < xMin - 1e-9 || x > xMax + 1e-9) return;
    // snap values that are whole numbers to within rounding
    const sx = Math.abs(x - Math.round(x)) < 1e-7 ? Math.round(x) : x;
    const sy = Math.abs(y) < 1e-9 ? 0 : Math.abs(y - Math.round(y)) < 1e-7 ? Math.round(y) : y;
    const same = pts.find((p) => Math.abs(p.x - sx) < tolX && Math.abs(p.y - sy) < tolY);
    if (same) {
      if (!same.kinds.includes(kind)) same.kinds.push(kind);
      return;
    }
    pts.push({ x: sx, y: sy, kinds: [kind] });
  };
  for (const f of fns) {
    const scale = Math.max(Math.abs(yMin), Math.abs(yMax));
    zeros(f, xMin, xMax, 1200, scale).slice(0, limit).forEach((x) => add(x, 0, 'root'));
    turningPoints(f, xMin, xMax)
      .slice(0, limit)
      .forEach((x) => {
        const y = f(x);
        // a turning point that touches the x axis is a (repeated) root too
        if (Math.abs(y) < 1e-6 * Math.max(1, scale)) add(x, 0, 'root');
        add(x, y, 'turning');
      });
    if (xMin <= 0 && xMax >= 0) add(0, f(0), 'y-intercept');
  }
  for (let i = 0; i < fns.length; i++) {
    for (let j = i + 1; j < fns.length; j++) {
      const f = fns[i];
      const g = fns[j];
      zeros((x) => f(x) - g(x), xMin, xMax, 1200, Math.max(Math.abs(yMin), Math.abs(yMax)))
        .slice(0, limit)
        .forEach((x) => add(x, f(x), 'intersection'));
    }
  }
  return pts;
}
