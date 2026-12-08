import { describe, expect, it } from 'vitest';
import { repairTex, texError } from './tex';

describe('repairTex', () => {
  it('closes missing braces', () => {
    expect(repairTex('\\frac{1}{')).toBe('\\frac{1}{}');
    expect(repairTex('\\sqrt{x+1')).toBe('\\sqrt{x+1}');
  });
  it('drops a stray closing brace', () => {
    expect(repairTex('x^2}')).toBe('x^2');
  });
  it('leaves escaped braces alone', () => {
    expect(repairTex('\\{1,2\\}')).toBe('\\{1,2\\}');
  });
  it('adds an invisible \\right for a lone \\left', () => {
    expect(repairTex('\\left( x')).toBe('\\left( x\\right.');
    expect(texError(repairTex('\\left( x'))).toBeNull();
  });
  it('leaves good maths unchanged', () => {
    expect(repairTex('\\frac{a}{b} + \\left(x\\right)')).toBe('\\frac{a}{b} + \\left(x\\right)');
  });
});

describe('texError', () => {
  it('explains common mistakes in plain words', () => {
    expect(texError('\\frac{1}{')).toBe('A { is missing its closing }.');
    expect(texError('x^2}')).toBe('There is a } without a matching {.');
    expect(texError('\\fracc{1}{2}')).toBe("\\fracc isn't a command I know. Check the spelling.");
    expect(texError('x^')).toBe('Something needs to follow ^, for example x^{2}.');
    expect(texError('x^2')).toBeNull();
  });
});
