import { describe, expect, it } from 'vitest';
import { antiderivative, derivative, parsePoly, polyTex } from './polyCalc';

const d = (s: string) => polyTex(derivative(parsePoly(s)!));
const i = (s: string) => polyTex(antiderivative(parsePoly(s)!));

describe('polynomial calculus', () => {
  it('reads polynomials in many spellings', () => {
    expect(polyTex(parsePoly('3x^2 - 4x + 1')!)).toBe('3x^{2} - 4x + 1');
    expect(polyTex(parsePoly('y = x³ + 2x')!)).toBe('x^{3} + 2x');
    expect(polyTex(parsePoly('$x^{4}-x$ with respect to x')!)).toBe('x^{4} - x');
    expect(polyTex(parsePoly('1/2x^2 + 0.5x')!)).toBe('\\frac{1}{2}x^{2} + \\frac{1}{2}x');
    expect(parsePoly('sin(x)')).toBeNull();
    expect(parsePoly('1/x')).toBeNull();
    expect(parsePoly('x y')).toBeNull();
    expect(parsePoly('')).toBeNull();
  });
  it('differentiates', () => {
    expect(d('x^3')).toBe('3x^{2}');
    expect(d('3x^2 - 4x + 1')).toBe('6x - 4');
    expect(d('7')).toBe('0');
    expect(d('-x^4 + 2x')).toBe('-4x^{3} + 2');
  });
  it('integrates', () => {
    expect(i('2x')).toBe('x^{2}');
    expect(i('x^3 + 2')).toBe('\\frac{1}{4}x^{4} + 2x');
    expect(i('-3x^2')).toBe('-x^{3}');
  });
});
