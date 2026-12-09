import { describe, expect, it } from 'vitest';
import { expand, factorise } from './algebra';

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
