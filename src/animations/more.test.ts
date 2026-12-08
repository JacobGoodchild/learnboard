import { describe, expect, it } from 'vitest';
import { erf, normalCdf, transformLabel } from './more';

describe('normal distribution', () => {
  it('matches known values', () => {
    expect(erf(0)).toBeCloseTo(0, 6);
    expect(normalCdf(1.96, 0, 1)).toBeCloseTo(0.975, 3);
    expect(normalCdf(1, 0, 1) - normalCdf(-1, 0, 1)).toBeCloseTo(0.6827, 3);
    expect(normalCdf(12, 10, 2)).toBeCloseTo(0.8413, 3);
  });
});

describe('transformation labels', () => {
  it('leaves out transformations that do nothing', () => {
    expect(transformLabel(0, 1, 1, 0, 0)).toBe('y = x²');
    expect(transformLabel(1, 1, 1, 0, 0)).toBe('y = sin x');
  });
  it('writes each part', () => {
    expect(transformLabel(1, 2, 3, 1, -1)).toBe('y = 2sin(3(x + 1)) − 1');
    expect(transformLabel(0, -1, 1, -2, 0)).toBe('y = −(x − 2)²');
    expect(transformLabel(3, 1, -1, 0, 0.5)).toBe('y = |−x| + 0.5');
  });
});
