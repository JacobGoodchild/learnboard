import { describe, expect, it } from 'vitest';
import { antiderivative, derivative, equationFacts, parsePoly, polyTex, solveEquation } from './polyCalc';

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

describe('solving equations', () => {
  it('solves linear equations', () => {
    expect(solveEquation('solve 3x + 5 = 20')).toMatchObject({ answer: 'x = 5', lines: ['3x + 5 = 20', '3x = 15', 'x = 5'] });
    expect(solveEquation('2x - 1 = x + 4')!.answer).toBe('x = 5');
    expect(solveEquation('4x = 6')!.answer).toBe('x = 3/2');
  });
  it('factorises when the roots are nice', () => {
    const s = solveEquation('x^2 - 5x + 6 = 0')!;
    expect(s.how).toBe('factorise');
    expect(s.lines).toContain('(x - 2)(x - 3) = 0');
    expect(s.answer).toBe('x = 2 or x = 3');
    expect(solveEquation('2x^2 + x - 3 = 0')!.lines).toContain('(2x + 3)(x - 1) = 0');
    expect(solveEquation('x^2 = 9')!.answer).toBe('x = -3 or x = 3');
    expect(solveEquation('x^2 - 6x + 9 = 0')!.how).toBe('repeated');
  });
  it('uses the formula otherwise, and spots no real roots', () => {
    const s = solveEquation('x^2 - 2x - 1 = 0')!;
    expect(s.how).toBe('formula');
    expect(s.answer).toBe('x = 1 ± √2, which is about -0.4142 or 2.414');
    expect(s.lines).toContain('x = 1 \\pm \\sqrt{2}');
    expect(solveEquation('x^2 + 3x + 1 = 0')!.answer).toMatch(/^x = \(-3 ± √5\)\/2/);
    expect(solveEquation('2x^2 - 6 = 0')!.lines).toContain('x = \\pm \\sqrt{3}');
    expect(solveEquation('x^2 + 1 = 0')!.how).toBe('none');
  });
  it('ignores the words around the equation', () => {
    expect(solveEquation('solve for x: 2x + 3 = 7')!.answer).toBe('x = 2');
    expect(solveEquation('Solve the equation 2x + 3 = 7 for x.')!.answer).toBe('x = 2');
    expect(solveEquation('find x when 5x = 20')!.answer).toBe('x = 4');
    expect(solveEquation('solve the quadratic x^2 - 1 = 0')!.answer).toBe('x = -1 or x = 1');
  });
  it('refuses what it cannot do', () => {
    expect(solveEquation('x^3 = 8')).toBeNull();
    expect(solveEquation('5 = 5')).toBeNull();
    expect(solveEquation('sin(x) = 0')).toBeNull();
  });
});

describe('equation facts for AI tutors', () => {
  it('solves unsolved equations written in LaTeX', () => {
    expect(equationFacts('x^{2} - 5x + 6 = 0')).toBe('x = 2 or x = 3');
    expect(equationFacts('\\text{Solve } x^{2} + 2x - 48 = 0')).toBe('x = -8 or x = 6');
    expect(equationFacts('\\frac{1}{2}x + 3 = 5')).toBe('x = 4');
    expect(equationFacts('x = 5')).toBeUndefined();
    expect(equationFacts('\\sin^2\\theta + \\cos^2\\theta = 1')).toBeUndefined();
    expect(equationFacts('(x - 2)(x - 3) = 0')).toBeUndefined();
  });
});
