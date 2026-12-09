import { describe, expect, it } from 'vitest';
import { keyPoints, nice } from './keypoints';

const view = { xMin: -5, xMax: 5, yMin: -6, yMax: 6 };
const coords = (fns: ((x: number) => number)[], v = view) =>
  keyPoints(fns, v)
    .map((p) => `${nice(p.x)},${nice(p.y)}:${[...p.kinds].sort().join('+')}`)
    .sort();

describe('graph key points', () => {
  it('finds roots, the y-intercept and the turning point of a quadratic', () => {
    expect(coords([(x) => x * x - 4])).toEqual(['−2,0:root', '0,−4:turning+y-intercept', '2,0:root'].sort());
  });

  it('treats a curve touching the axis as a root and a turning point', () => {
    expect(coords([(x) => (x - 1) ** 2])).toEqual(['0,1:y-intercept', '1,0:root+turning']);
  });

  it('ignores the jump across an asymptote', () => {
    expect(coords([(x) => 1 / x])).toEqual([]);
    expect(coords([(x) => Math.tan(x)], { xMin: -3, xMax: 3, yMin: -6, yMax: 6 })).toEqual(['0,0:root+y-intercept']);
  });

  it('finds where two curves meet', () => {
    const pts = coords([(x) => x * x, (x) => x + 2]);
    expect(pts).toContain('−1,1:intersection');
    expect(pts).toContain('2,4:intersection');
  });

  it('rounds for display', () => {
    expect(nice(Math.PI)).toBe('3.14');
    expect(nice(-2.0000000001)).toBe('−2');
    expect(nice(-0)).toBe('0');
  });
});

describe('nice numbers', () => {
  it('keeps short exact decimals and rounds the rest', () => {
    expect(nice(-3.125)).toBe('−3.125');
    expect(nice(2.5)).toBe('2.5');
    expect(nice(4)).toBe('4');
    expect(nice(-0.0000001)).toBe('0');
    expect(nice(Math.SQRT2)).toBe('1.41');
    expect(nice(-2.345678)).toBe('−2.35');
    expect(nice(1 / 3)).toBe('0.33');
  });
});
