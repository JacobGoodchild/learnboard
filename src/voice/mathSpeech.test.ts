import { describe, expect, it } from 'vitest';
import { latexToSpeech, speakable } from './mathSpeech';

describe('maths to speech', () => {
  it('reads common expressions', () => {
    expect(latexToSpeech('x^2 + 3x - 4 = 0')).toBe('x squared plus 3 x minus 4 equals 0');
    expect(latexToSpeech('\\frac{dy}{dx}')).toBe('d y by d x');
    expect(latexToSpeech('\\frac{1}{2}')).toBe('1 over 2');
    expect(latexToSpeech('\\sqrt{x}')).toBe('root x');
    expect(latexToSpeech('\\sin^2\\theta + \\cos^2\\theta = 1')).toBe('sine squared theta plus cos squared theta equals 1');
  });

  it('reads A-level notation the way a teacher would say it', () => {
    expect(latexToSpeech('\\log_2 8 = 3')).toBe('log base 2 of 8 equals 3');
    expect(latexToSpeech('f(x) = x^2')).toBe('f of x equals x squared');
    expect(latexToSpeech("f'(x)")).toBe('f dash of x');
    expect(latexToSpeech('\\sin(2x)')).toBe('sine of 2 x');
    expect(latexToSpeech('|x-1| < 3')).toBe('mod x minus 1, is less than 3');
    expect(latexToSpeech('P(A|B)')).toBe('P of A given B');
    expect(latexToSpeech('(x+1)^3')).toBe('x plus 1, all cubed');
    expect(latexToSpeech('x^{10}')).toBe('x to the power 10');
    expect(latexToSpeech('\\binom{n}{r}')).toBe('n choose r');
    expect(latexToSpeech('x \\in \\mathbb{R}')).toBe('x in the real numbers');
    expect(latexToSpeech('\\frac{\\pi}{2}')).toBe('pi over 2');
    expect(latexToSpeech('\\sqrt{x+1}')).toBe('the square root of x plus 1,');
    expect(latexToSpeech('a(b + c)')).toBe('a b plus c');
  });

  it('cleans chat text for speaking', () => {
    expect(speakable('So **remember**: $a^2 + b^2 = c^2$.')).toBe('So remember: a squared plus b squared equals c squared .');
  });
});
