import { describe, expect, it } from 'vitest';
import { binomialPmf, maclaurinTerms, newtonSteps } from './extra';

describe('Newton–Raphson', () => {
  it('finds √2 quickly', () => {
    const xs = newtonSteps((x) => x * x - 2, (x) => 2 * x, 3, 5);
    expect(xs[xs.length - 1]).toBeCloseTo(Math.SQRT2, 10);
    expect(xs[1]).toBeCloseTo(11 / 6, 10);
  });
  it('stops when the tangent is flat', () => {
    expect(newtonSteps((x) => x * x - 2, (x) => 2 * x, 0, 5)).toEqual([0]);
  });
});

describe('binomial distribution', () => {
  it('adds up to one and matches known values', () => {
    const pmf = binomialPmf(10, 0.3);
    expect(pmf.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(pmf[3]).toBeCloseTo(0.2668, 4);
    expect(pmf.slice(0, 4).reduce((a, b) => a + b, 0)).toBeCloseTo(0.6496, 4);
  });
  it('handles p = 0 and p = 1', () => {
    expect(binomialPmf(3, 0)).toEqual([1, 0, 0, 0]);
    expect(binomialPmf(3, 1)).toEqual([0, 0, 0, 1]);
  });
});

describe('Maclaurin series', () => {
  it('gives the textbook terms', () => {
    expect(maclaurinTerms(0, 3)).toEqual([[1, 1], [3, -1 / 6], [5, 1 / 120]]);
    expect(maclaurinTerms(2, 3)).toEqual([[0, 1], [1, 1], [2, 0.5]]);
    expect(maclaurinTerms(3, 3)).toEqual([[1, 1], [2, -0.5], [3, 1 / 3]]);
  });
});
