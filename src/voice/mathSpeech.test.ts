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

  it('cleans chat text for speaking', () => {
    expect(speakable('So **remember**: $a^2 + b^2 = c^2$.')).toBe('So remember: a squared plus b squared equals c squared .');
  });
});
