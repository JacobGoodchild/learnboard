import { describe, expect, it } from 'vitest';
import { messageBlocks, wrap } from './notes';

describe('lesson notes', () => {
  it('splits display maths out and reads inline maths as text', () => {
    expect(messageBlocks('So $x^2 = 4$, giving:\n$$x = \\pm 2$$\nWell done.')).toEqual([
      { kind: 'text', text: 'So x² = 4, giving:' },
      { kind: 'math', tex: 'x = \\pm 2' },
      { kind: 'text', text: 'Well done.' },
    ]);
  });

  it('wraps words to the width', () => {
    const measure = (s: string) => s.length * 10;
    expect(wrap('aa bb cc dd', 50, measure)).toEqual(['aa bb', 'cc dd']);
    expect(wrap('one\ntwo', 500, measure)).toEqual(['one', 'two']);
  });
});
