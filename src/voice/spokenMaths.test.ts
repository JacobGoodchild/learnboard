import { describe, expect, it } from 'vitest';
import { mathsInSpeech, speechToLatex, writeCommand } from './spokenMaths';

describe('spoken maths to LaTeX', () => {
  const cases: [string, string][] = [
    ['x squared minus thirteen x plus forty equals zero', 'x^{2} - 13x + 40 = 0'],
    ['x² - 13x + 40 = 0', 'x^{2} - 13x + 40 = 0'],
    ['three x plus five equals twenty', '3x + 5 = 20'],
    ['x to the power of four', 'x^{4}'],
    ['x to the fourth', 'x^{4}'],
    ['x to the minus two', 'x^{-2}'],
    ['two x cubed', '2x^{3}'],
    ['one over x', '\\frac{1}{x}'],
    ['three x over four', '\\frac{3x}{4}'],
    ['a half', '\\frac{1}{2}'],
    ['two thirds', '\\frac{2}{3}'],
    ['two point five', '2.5'],
    ['one hundred and five', '105'],
    ['twenty one', '21'],
    ['square root of x', '\\sqrt{x}'],
    ['the square root of open bracket x plus one close bracket', '\\sqrt{x + 1}'],
    ['open bracket x plus three close bracket open bracket x minus two close bracket', '(x + 3)(x - 2)'],
    ['two open bracket x plus one close bracket equals six', '2(x + 1) = 6'],
    ['x plus one all over two', '\\frac{x + 1}{2}'],
    ['open bracket x minus thirteen over two close bracket squared', '\\left(x - \\frac{13}{2}\\right)^{2}'],
    ['x equals minus b plus or minus root b squared minus four a c all over two a', 'x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}'],
    ['sine of x', '\\sin x'],
    ['sine squared x plus cos squared x equals one', '\\sin^{2} x + \\cos^{2} x = 1'],
    ['d y by d x equals six x', '\\frac{dy}{dx} = 6x'],
    ['the integral of x squared d x', '\\int x^{2} \\, dx'],
    ['integral from zero to two of three x d x', '\\int_{0}^{2} 3x \\, dx'],
    ['e to the x', 'e^{x}'],
    ['x is greater than or equal to five', 'x \\geq 5'],
    ['two pi r', '2\\pi r'],
    ['f of x equals x squared', 'f(x) = x^{2}'],
    ['three times four', '3 \\times 4'],
    ['negative three', '-3'],
    ['x is five', 'x = 5'],
    ['e to the two x', 'e^{2x}'],
    ['x squared y', 'x^{2}y'],
    ['n factorial', 'n!'],
    ['log base two of x', '\\log_{2} x'],
    ['log base ten of open bracket x plus one close bracket', '\\log_{10}(x + 1)'],
    ['the modulus of x minus three', '\\left|x\\right| - 3'],
    ['mod open bracket x minus three close bracket', '\\left|x - 3\\right|'],
    ['u sub n plus one equals two u sub n', 'u_{n} + 1 = 2u_{n}'],
    ['u sub open bracket n plus one close bracket equals two u sub n', 'u_{n + 1} = 2u_{n}'],
    ['a squared plus b squared equals c squared', 'a^{2} + b^{2} = c^{2}'],
    ['pi r squared', '\\pi r^{2}'],
    ['three over x squared', '\\frac{3}{x^{2}}'],
  ];
  for (const [said, tex] of cases) it(said, () => expect(speechToLatex(said)).toBe(tex));
});

describe('finding the maths in a sentence', () => {
  it('wraps the maths and keeps the words', () => {
    expect(mathsInSpeech('solve x squared minus four equals zero')).toBe('solve $x^{2} - 4 = 0$');
    expect(mathsInSpeech('x equals eight or x equals five')).toBe('$x = 8$ or $x = 5$');
    expect(mathsInSpeech('differentiate three x squared plus two x')).toBe('differentiate $3x^{2} + 2x$');
  });

  it('leaves ordinary sentences alone', () => {
    for (const s of ['can you go over that again', 'how do I do this', 'go to the next question', 'I think the answer is 5', 'add 3 to both sides', 'what is a quadratic', 'I got it wrong three times', 'plus I need help', 'how many times does it cross', 'I am stuck on question 2 part b', 'take away the brackets']) {
      expect(mathsInSpeech(s)).toBe(s);
    }
  });

  it('keeps the capital I', () => {
    expect(mathsInSpeech('I got x equals minus four and x equals two')).toBe('I got $x = -4$ and $x = 2$');
  });

  it('understands write commands', () => {
    expect(writeCommand('write x squared plus one')).toBe('x^{2} + 1');
    expect(writeCommand('put x equals three on the board')).toBe('x = 3');
    expect(writeCommand('what is x squared')).toBeNull();
  });
});

import { sentenceToLatex } from './spokenMaths';
describe('dictated lines', () => {
  it('keeps words as words and maths as maths', () => {
    expect(sentenceToLatex('so x equals five')).toBe('\\text{so }x = 5');
    expect(sentenceToLatex('complete the square')).toBe('\\text{complete the square}');
    expect(sentenceToLatex('x squared minus four equals zero so x equals two')).toBe('x^{2} - 4 = 0\\text{ so }x = 2');
  });
});

describe('more ways of saying maths', () => {
  it.each([
    ['4 thirds pi r cubed', '\\frac{4}{3}\\pi r^{3}'],
    ['x plus 1 all squared', '(x + 1)^{2}'],
    ['minus b plus or minus root b squared minus 4ac all over 2a', '\\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}'],
    ['sin of 30 degrees', '\\sin 30^{\\circ}'],
    ['two fifths of 20', '\\frac{2}{5} \\times 20'],
    ['5 percent of 200', '5\\% \\times 200'],
    ['the limit as x tends to 0 of sin x over x', '\\lim_{x \\to 0} \\frac{\\sin x}{x}'],
    ['sum from r equals 1 to n of r', '\\sum_{r=1}^{n} r'],
    ['x to the half', 'x^{\\frac{1}{2}}'],
    ['one and a half', '1\\frac{1}{2}'],
    ['inverse sine of 0.5', '\\sin^{-1} 0.5'],
    ['tan to the minus 1 of x', '\\tan^{-1} x'],
    ['x bar', '\\bar{x}'],
    ['p of a given b', 'P(A \\mid B)'],
  ])('%s', (said, tex) => expect(speechToLatex(said)).toBe(tex));
});
