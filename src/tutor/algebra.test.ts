import { describe, expect, it } from 'vitest';
import { expand, factorise, solveWithBrackets } from './algebra';
import { parsePoly, solveEquation } from './polyCalc';

describe('expanding brackets', () => {
  it('multiplies out with every product shown', () => {
    const w = expand('(x + 3)(x - 2)')!;
    expect(w.lines).toEqual(['(x + 3)(x - 2)', '= x^{2} - 2x + 3x - 6', '= x^{2} + x - 6']);
    expect(expand('3(x + 2)')!.result).toBe('3x + 6');
    expect(expand('(2x - 1)^2')!.result).toBe('4x^{2} - 4x + 1');
    expect(expand('x(x + 4)')!.result).toBe('x^{2} + 4x');
    expect(expand('(x+1)(x+2)(x+3)')!.result).toBe('x^{3} + 6x^{2} + 11x + 6');
    expect(expand('-(x - 5)')!.result).toBe('-x + 5');
    expect(expand('(x - 5)')).toBeNull(); // nothing to multiply
  });
  it('refuses things that are not products of brackets', () => {
    expect(expand('x^2 + 1')).toBeNull();
    expect(expand('sin(x)(x+1)')).toBeNull();
  });
});

describe('factorising', () => {
  it('factorises quadratics', () => {
    expect(factorise('x^2 + x - 6')!.result).toBe('(x + 3)(x - 2)');
    expect(factorise('2x^2 + x - 3')!.result).toBe('(2x + 3)(x - 1)');
    expect(factorise('x^2 - 9')!.result).toBe('(x + 3)(x - 3)');
    expect(factorise('x^2 - 6x + 9')!.result).toBe('(x - 3)^2');
    expect(factorise('2x^2 + 10x + 12')!.result).toBe('2(x + 3)(x + 2)');
  });
  it('takes out common factors', () => {
    expect(factorise('x^2 + 4x')!.result).toBe('x(x + 4)');
    expect(factorise('6x + 9')!.result).toBe('3(2x + 3)');
  });
  it("says when it won't factorise", () => {
    expect(factorise('x^2 + x + 1')).toBeNull();
    expect(factorise('x^2 - 2')).toBeNull();
  });
});

describe('equations with brackets', () => {
  it('expands, then solves', () => {
    const s = solveWithBrackets('solve 3(x - 2) + 4 = 2(x + 1)')!;
    expect(s.lines[0]).toBe('3(x - 2) + 4 = 2(x + 1)');
    expect(s.lines[1]).toBe('3x - 2 = 2x + 2');
    expect(s.tex).toBe('x = 4');
    expect(s.intro).toMatch(/^Expand the brackets first/);
    expect(solveWithBrackets('-(x - 4) = 2')!.tex).toBe('x = 2');
    expect(solveWithBrackets('x(x + 2) = 15')!.answer).toBe('x = -5 or x = 3');
  });

  it("doesn't expand a product that's already equal to zero", () => {
    const s = solveWithBrackets('(x + 1)(x - 3) = 0')!;
    expect(s.lines).toEqual(['(x + 1)(x - 3) = 0', 'x = -1 \\ \\text{or}\\ x = 3']);
    expect(s.intro).toMatch(/one of them must be zero/);
  });

  it('leaves equations without brackets to the plain solver', () => {
    expect(solveWithBrackets('2x + 1 = 5')).toBeNull();
    expect(solveWithBrackets('(x + 1 = 5')).toBeNull();
  });

  it('reads powers with more than one digit', () => {
    expect(expand('(x + 1)^10')).toBeNull(); // too big to show, but never a wrong answer
    expect(expand('(x+1)^{2}')!.result).toBe('x^{2} + 2x + 1');
  });
});

describe('small fixes', () => {
  it('divides by a number after x', () => {
    expect(parsePoly('3x/4 + 1')).toEqual([{ c: { n: 3, d: 4 }, p: 1 }, { c: { n: 1, d: 1 }, p: 0 }]);
    expect(parsePoly('3/4/5')).toBeNull();
    expect(solveEquation('x/2 = 3')!.tex).toBe('x = 6');
  });

  it('writes a zero root as x, not (x + 0)', () => {
    expect(solveEquation('x^2 - 3x = 0')!.lines).toContain('x(x - 3) = 0');
    expect(solveEquation('x^2 = 0')!.lines).toEqual(['x^{2} = 0', 'x = 0']);
    expect(solveEquation('x = 0')!.lines).toEqual(['x = 0']);
  });
});
