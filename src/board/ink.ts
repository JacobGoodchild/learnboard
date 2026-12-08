import { getStroke, type StrokeOptions } from 'perfect-freehand';

export interface InkStyle {
  size: number;
  thinning: number;
  /** Use speed to fake pressure (mouse / touch). */
  simulatePressure: boolean;
  highlighter: boolean;
}

export function strokeOptions(style: InkStyle, last = true): StrokeOptions {
  if (style.highlighter) {
    return {
      size: style.size,
      thinning: 0,
      smoothing: 0.6,
      streamline: 0.45,
      simulatePressure: false,
      start: { cap: true },
      end: { cap: true },
      last,
    };
  }
  return {
    size: style.size,
    thinning: style.thinning,
    smoothing: 0.55,
    streamline: 0.42,
    simulatePressure: style.simulatePressure,
    easing: (t) => Math.sin((t * Math.PI) / 2),
    start: { taper: false, cap: true },
    end: { taper: false, cap: true },
    last,
  };
}

/** points is a flat array [x, y, pressure, x, y, pressure, ...]. */
export function outline(points: number[], style: InkStyle, last = true): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i < points.length; i += 3) pts.push([points[i], points[i + 1], points[i + 2]]);
  if (pts.length === 1) pts.push([pts[0][0] + 0.01, pts[0][1] + 0.01, pts[0][2]]);
  return getStroke(pts, strokeOptions(style, last));
}

export function outlineToPath2D(stroke: number[][]): Path2D {
  const p = new Path2D();
  const len = stroke.length;
  if (len < 3) return p;
  const avg = (a: number, b: number) => (a + b) / 2;
  let a = stroke[0];
  let b = stroke[1];
  const c = stroke[2];
  p.moveTo(a[0], a[1]);
  p.quadraticCurveTo(b[0], b[1], avg(b[0], c[0]), avg(b[1], c[1]));
  for (let i = 2; i < len - 1; i++) {
    a = stroke[i];
    b = stroke[i + 1];
    p.quadraticCurveTo(a[0], a[1], avg(a[0], b[0]), avg(a[1], b[1]));
  }
  p.closePath();
  return p;
}

/** Squared distance from point to segment. */
export function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx - px;
  const y = ay + t * dy - py;
  return x * x + y * y;
}

/**
 * Remove the parts of a polyline within radius r of (cx, cy).
 * Returns the surviving pieces (each a flat [x,y,p,...] array). Densifies long segments first
 * so that erasing the middle of a straight stroke works.
 */
export function erasePoints(points: number[], cx: number, cy: number, r: number, step: number): number[][] {
  const dense: number[] = [];
  for (let i = 0; i < points.length; i += 3) {
    if (i > 0) {
      const x0 = points[i - 3];
      const y0 = points[i - 2];
      const p0 = points[i - 1];
      const dx = points[i] - x0;
      const dy = points[i + 1] - y0;
      const n = Math.floor(Math.hypot(dx, dy) / step);
      for (let k = 1; k < n; k++) {
        const t = k / n;
        dense.push(x0 + dx * t, y0 + dy * t, p0 + (points[i + 2] - p0) * t);
      }
    }
    dense.push(points[i], points[i + 1], points[i + 2]);
  }
  const pieces: number[][] = [];
  let cur: number[] = [];
  const r2 = r * r;
  for (let i = 0; i < dense.length; i += 3) {
    const dx = dense[i] - cx;
    const dy = dense[i + 1] - cy;
    if (dx * dx + dy * dy <= r2) {
      if (cur.length >= 6) pieces.push(cur);
      cur = [];
    } else cur.push(dense[i], dense[i + 1], dense[i + 2]);
  }
  if (cur.length >= 6) pieces.push(cur);
  return pieces;
}

export function bounds(points: number[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    minX = Math.min(minX, points[i]);
    maxX = Math.max(maxX, points[i]);
    minY = Math.min(minY, points[i + 1]);
    maxY = Math.max(maxY, points[i + 1]);
  }
  return { minX, minY, maxX, maxY };
}
