import { describe, expect, it } from 'vitest';
import { tidyLatex } from './tidy';
import { decodeByteLevel } from './bytelevel';

describe('handwriting LaTeX tidy-up', () => {
  it('joins tokens', () => {
    expect(tidyLatex('x ^ { 2 } + 3 x - 4 = 0')).toBe('x^{2}+3x-4=0');
  });
  it('fixes function names and spacing commands', () => {
    expect(tidyLatex('\\int s i n \\ x \\ d x')).toBe('\\int\\sin\\,x\\,dx');
    expect(tidyLatex('\\chi+1')).toBe('x+1');
    expect(tidyLatex('f \\operatorname { s i n } \\textbf { x } \\space d \\textbf { x }')).toBe('f\\sin x\\,dx');
    expect(tidyLatex('\\frac { d y } { d x }')).toBe('\\frac{dy}{dx}');
  });
});

describe('byte-level decoding', () => {
  it('maps GPT-2 style byte characters back to text', () => {
    expect(decodeByteLevel(['x', 'Ġ+', 'Ġ1'])).toBe('x +1'.replace('+1', '+ 1'));
  });
  it('unwraps bold and italic wrappers', () => {
    expect(tidyLatex('\\mathbf { O = 3 }')).toBe('O=3');
    expect(tidyLatex('\\boldsymbol { \\frac { 1 } { 2 } }')).toBe('\\frac{1}{2}');
  });
});
