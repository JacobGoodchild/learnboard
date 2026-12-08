import { describe, expect, it } from 'vitest';
import { ReplyParser } from './protocol';

function run(chunks: string[]) {
  const p = new ReplyParser();
  const out = chunks.flatMap((c) => p.push(c));
  return [...out, ...p.end()];
}

describe('reply parser', () => {
  it('splits speech and board maths, even when streamed in pieces', () => {
    const steps = run(['Let us factorise. First write', ' it down:\n$$x^2 - 5x', ' + 6 = 0$$\nWhat two numbers multiply to $6$? Think about it.']);
    expect(steps).toEqual([
      { say: 'Let us factorise.' },
      { say: 'First write it down:' },
      { action: { type: 'write_latex', latex: 'x^2 - 5x + 6 = 0' } },
      { say: 'What two numbers multiply to $6$?' },
      { say: 'Think about it.' },
    ]);
  });

  it('understands bracket commands', () => {
    const steps = run(['Here is the curve.\n[plot: y = x^2', ' - 4]\n[circle]\n[animation: unit circle]\n[note: Roots at ±2]']);
    expect(steps).toEqual([
      { say: 'Here is the curve.' },
      { action: { type: 'plot', expressions: ['y = x^2 - 4'] } },
      { action: { type: 'highlight', target: 'last', style: 'circle' } },
      { action: { type: 'insert_animation', animation: 'unit-circle' } },
      { action: { type: 'sticky_note', text: 'Roots at ±2' } },
    ]);
  });

  it('ignores thinking and keeps intervals', () => {
    const steps = run(['<think>hmm</th', 'ink>The interval is [0, 1]. Good.']);
    expect(steps).toEqual([{ say: 'The interval is [0, 1].' }, { say: 'Good.' }]);
  });

  it('puts \\[ \\] and ```latex blocks on the board, even when split across chunks', () => {
    const steps = run(['Write this:\n\\', '[ x^2 = 4 \\', ']\nThen ```latex\nx = \\pm 2\n``', '`\nDone.']);
    expect(steps).toEqual([
      { say: 'Write this:' },
      { action: { type: 'write_latex', latex: 'x^2 = 4' } },
      { say: 'Then' },
      { action: { type: 'write_latex', latex: 'x = \\pm 2' } },
      { say: 'Done.' },
    ]);
  });

  it('keeps \\( \\) maths inside speech', () => {
    expect(run(['So \\(x = 3\\). Nice.'])).toEqual([{ say: 'So $x = 3$.' }, { say: 'Nice.' }]);
  });

  it('does not mistake a line-break spacing for maths', () => {
    expect(run(['$$a \\\\[2pt] b$$'])).toEqual([{ action: { type: 'write_latex', latex: 'a \\\\[2pt] b' } }]);
  });

  it('writes an unfinished \\[ block at the end', () => {
    expect(run(['Look: \\[ y = mx + c'])).toEqual([{ say: 'Look:' }, { action: { type: 'write_latex', latex: 'y = mx + c' } }]);
  });

  it('does not split decimals', () => {
    expect(run(['The answer is 3.5 metres. Next.'])).toEqual([{ say: 'The answer is 3.5 metres.' }, { say: 'Next.' }]);
  });
});
