import { describe, expect, it } from 'vitest';
import { looksLikeWriting } from './autoMath';

const b = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

describe('instant maths: is it writing?', () => {
  it('reads a line of small strokes', () => {
    expect(looksLikeWriting([b(0, 0, 30, 40), b(40, 5, 20, 30), b(70, 0, 30, 40)], [])).toBe(true);
  });
  it('leaves a big circle, a tall drawing or notes over a graph alone', () => {
    expect(looksLikeWriting([b(0, 0, 400, 300)], [])).toBe(false);
    expect(looksLikeWriting([b(0, 0, 30, 40), b(0, 200, 30, 120)], [])).toBe(false);
    expect(looksLikeWriting([b(10, 10, 30, 40), b(50, 10, 30, 40)], [b(0, 0, 300, 200)])).toBe(false);
  });
});

import { looksLikeWords } from './autoMath';
describe('instant maths: words or maths?', () => {
  it('keeps handwritten words as handwriting', () => {
    expect(looksLikeWords('\\text{Turning point}')).toBe(true);
    expect(looksLikeWords('Turningpoint')).toBe(true);
    expect(looksLikeWords('readitstraight')).toBe(true);
  });
  it('converts maths, even with letters in it', () => {
    for (const m of ['x^{2}-13x+40=0', '\\left(x-\\frac{13}{2}\\right)^{2}=\\frac{9}{4}', 'x=\\frac{13}{2}\\pm\\frac{3}{2}', '\\sin x+\\cos x', 'abc', 'y=mx+c', 'x+1']) {
      expect(looksLikeWords(m), m).toBe(false);
    }
  });
});
