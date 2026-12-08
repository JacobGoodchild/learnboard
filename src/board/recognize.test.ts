import { describe, expect, it } from 'vitest';
import { recogniseShape } from './recognize';

// a little deterministic wobble, like a hand
let seed = 1;
const jitter = (amt: number) => {
  seed = (seed * 16807) % 2147483647;
  return ((seed / 2147483647) * 2 - 1) * amt;
};

function path(points: [number, number][], step = 4, wobble = 1.5): number[] {
  const out: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push(ax + ((bx - ax) * k) / n + jitter(wobble), ay + ((by - ay) * k) / n + jitter(wobble), 0.5);
  }
  const [lx, ly] = points[points.length - 1];
  out.push(lx, ly, 0.5);
  return out;
}

function circle(cx: number, cy: number, rx: number, ry: number, wobble = 2, overshoot = 0.05) {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 60 * (1 + overshoot); i++) {
    const a = (i / 60) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx + jitter(wobble), cy + Math.sin(a) * ry + jitter(wobble)]);
  }
  return path(pts, 100, 0);
}

describe('shape recognition', () => {
  it('finds straight lines', () => {
    const r = recogniseShape(path([[0, 0], [200, 60]]));
    expect(r?.kind).toBe('line');
  });

  it('finds circles and ellipses', () => {
    expect(recogniseShape(circle(100, 100, 80, 80))?.kind).toBe('ellipse');
    const e = recogniseShape(circle(0, 0, 120, 50));
    expect(e?.kind).toBe('ellipse');
    if (e?.kind === 'ellipse') expect(e.rx).toBeGreaterThan(e.ry * 2);
  });

  it('finds rectangles', () => {
    const r = recogniseShape(path([[0, 0], [200, 2], [198, 120], [2, 118], [3, 4]]));
    expect(r?.kind).toBe('rect');
  });

  it('finds triangles', () => {
    const r = recogniseShape(path([[0, 150], [90, 0], [180, 150], [4, 148]]));
    expect(r?.kind).toBe('polygon');
    if (r?.kind === 'polygon') expect(r.points.length).toBe(3);
  });

  it('leaves squiggles and writing alone', () => {
    const squiggle: [number, number][] = [];
    for (let i = 0; i < 40; i++) squiggle.push([i * 6, Math.sin(i / 2) * 30]);
    expect(recogniseShape(path(squiggle))).toBeNull();
    expect(recogniseShape(path([[0, 0], [3, 3]]))).toBeNull();
  });
});
