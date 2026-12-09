import { describe, expect, it } from 'vitest';
import { latexToSpeech } from './mathSpeech';

describe('speaking solver answers', () => {
  it('reads them naturally', () => {
    const say = (t: string) => latexToSpeech(t).replace(/\s+/g, ' ').trim();
    expect(say('x = 2 \\ \\text{or}\\ x = 3')).toBe('x equals 2 or x equals 3');
    expect(say('x = 1 \\pm \\sqrt{2}')).toMatch(/^x equals 1 plus or minus root 2/);
    expect(say('x = -\\frac{3}{2}')).toMatch(/minus 3 over 2|minus three halves/);
  });
});
