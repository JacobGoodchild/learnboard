/**
 * Recognises a rough pen stroke as a clean shape: a straight line, an ellipse, a triangle or a
 * four-sided shape. Points are flat [x, y, pressure, x, y, pressure, ...] in board units.
 */

export type Pt = { x: number; y: number };

export type Recognised =
  | { kind: 'line'; a: Pt; b: Pt }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'polygon'; points: Pt[] };

function toPts(flat: number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < flat.length; i += 3) out.push({ x: flat[i], y: flat[i + 1] });
  return out;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function distToSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (!len2) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer–Douglas–Peucker simplification of an open path. */
function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  let worst = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToSegment(pts[i], pts[0], pts[pts.length - 1]);
    if (d > worst) {
      worst = d;
      idx = i;
    }
  }
  if (worst <= eps) return [pts[0], pts[pts.length - 1]];
  const left = simplify(pts.slice(0, idx + 1), eps);
  const right = simplify(pts.slice(idx), eps);
  return left.slice(0, -1).concat(right);
}

/** Corners of a closed path: simplify, starting from the point farthest from the start so a corner isn't missed. */
function corners(pts: Pt[], eps: number): Pt[] {
  let far = 0;
  let fd = 0;
  pts.forEach((p, i) => {
    const d = dist(p, pts[0]);
    if (d > fd) {
      fd = d;
      far = i;
    }
  });
  const loop = pts.slice(far).concat(pts.slice(0, far + 1));
  let s = simplify(loop, eps);
  if (s.length > 1 && dist(s[0], s[s.length - 1]) < eps * 1.5) s = s.slice(0, -1);
  // merge corners that are very close together
  const out: Pt[] = [];
  for (const p of s) if (!out.length || dist(out[out.length - 1], p) > eps * 1.2) out.push(p);
  if (out.length > 2 && dist(out[0], out[out.length - 1]) < eps * 1.2) out.pop();
  // drop "corners" that are really on a straight edge
  for (let i = 0; i < out.length && out.length > 3; ) {
    const a = out[(i - 1 + out.length) % out.length];
    const b = out[(i + 1) % out.length];
    if (distToSegment(out[i], a, b) < eps * 0.9) out.splice(i, 1);
    else i++;
  }
  return out;
}

/** minSize: smaller strokes (like handwriting) are never turned into shapes. */
export function recogniseShape(flat: number[], minSize = 0): Recognised | null {
  const pts = toPts(flat);
  if (pts.length < 4) return null;
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += dist(pts[i - 1], pts[i]);
  const start = pts[0];
  const end = pts[pts.length - 1];
  const span = dist(start, end);
  if (length < 24) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const size = Math.max(w, h);
  if (size < minSize) return null;

  // Straight line: every point close to the chord, and the path isn't much longer than the chord.
  if (span > 20 && length < span * 1.15) {
    let worst = 0;
    for (const p of pts) worst = Math.max(worst, distToSegment(p, start, end));
    if (worst < Math.max(5, span * 0.07)) return { kind: 'line', a: { ...start }, b: { ...end } };
  }

  // Closed shapes: the ends meet up.
  const closed = span < Math.max(18, length * 0.18) && length > 60 && Math.min(w, h) > 12;
  if (!closed) return null;

  // Ellipse test: in coordinates scaled to the bounding box, points sit at radius 0.5.
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  let dev = 0;
  for (const p of pts) dev += Math.abs(Math.hypot((p.x - cx) / w, (p.y - cy) / h) - 0.5);
  dev /= pts.length;

  const c = corners(pts, size * 0.09);
  if (dev < 0.035 || (dev < 0.06 && c.length > 4)) return { kind: 'ellipse', cx, cy, rx: w / 2, ry: h / 2 };
  if (c.length === 3) return { kind: 'polygon', points: c };
  if (c.length === 4) {
    // nearly axis-aligned rectangles become exact rectangles
    const square = c.every((p) => (Math.abs(p.x - minX) < size * 0.12 || Math.abs(p.x - maxX) < size * 0.12) && (Math.abs(p.y - minY) < size * 0.12 || Math.abs(p.y - maxY) < size * 0.12));
    if (square) return { kind: 'rect', x: minX, y: minY, w, h };
    return { kind: 'polygon', points: c };
  }
  if (dev < 0.08) return { kind: 'ellipse', cx, cy, rx: w / 2, ry: h / 2 };
  return null;
}
