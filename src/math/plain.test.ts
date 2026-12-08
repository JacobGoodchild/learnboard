import { describe, expect, it } from 'vitest';
import { texToPlain } from './plain';

describe('texToPlain', () => {
  it('reads like handwriting', () => {
    expect(texToPlain('y = x^2 - 4')).toBe('y = x² - 4');
    expect(texToPlain('y = \\frac{1}{x}')).toBe('y = 1/x');
    expect(texToPlain('y = \\frac{x+1}{x-1}')).toBe('y = (x+1)/(x-1)');
    expect(texToPlain('y = \\sqrt{x+1}')).toBe('y = √(x+1)');
    expect(texToPlain('y = 2\\sin(\\pi x)')).toBe('y = 2sin(π x)');
    expect(texToPlain('y = e^{-x}')).toBe('y = e⁻ˣ');
    expect(texToPlain('y = x^{1/2}')).toBe('y = x^(1/2)');
    expect(texToPlain('y = \\left(x+1\\right)^2')).toBe('y = (x+1)²');
  });
});
