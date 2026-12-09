import { describe, expect, it } from 'vitest';
import { solveSimultaneous } from './simultaneous';

describe('simultaneous equations', () => {
  it('solves by elimination, showing the steps', () => {
    const s = solveSimultaneous('solve 2x + y = 7 and x - y = 2')!;
    expect(s.answer).toBe('x = 3, y = 1');
    expect(s.lines[0]).toBe('2x + y = 7 \\quad (1)');
    expect(s.lines).toContain('(1) + (2): \\; 3x = 9');
    expect(solveSimultaneous('3x + 2y = 12, x + 2y = 8')!.lines).toContain('(1) - (2): \\; 2x = 4');
    expect(solveSimultaneous('2x + 3y = 13 and 3x + 2y = 12')!.lines).toContain('(1) \\times 2: \\; 4x + 6y = 26 \\quad (3)');
    expect(s.lines.at(-1)).toBe('x = 3, \\; y = 1');
  });
  it('handles other layouts and fractions', () => {
    expect(solveSimultaneous('3x + 2y = 12, x + 2y = 8')!.answer).toBe('x = 2, y = 3');
    expect(solveSimultaneous('y = 2x + 1; y = -x + 7')!.answer).toBe('x = 2, y = 5');
    expect(solveSimultaneous('x + y = 1 and x - y = 2')!.answer).toBe('x = 3/2, y = -1/2');
    expect(solveSimultaneous('x = 4 and x + y = 10')!.answer).toBe('x = 4, y = 6');
  });
  it('ignores the words around them', () => {
    expect(solveSimultaneous('Solve the simultaneous equations 2x + y = 7 and x - y = 2.')!.answer).toBe('x = 3, y = 1');
  });
  it('spots parallel lines and refuses non-examples', () => {
    expect(solveSimultaneous('x + y = 1 and 2x + 2y = 5')!.how).toBe('parallel');
    expect(solveSimultaneous('solve x^2 = 4')).toBeNull();
    expect(solveSimultaneous('solve 3x + 5 = 20')).toBeNull();
    expect(solveSimultaneous('x + y = 3 and x^2 + y = 5')).toBeNull();
  });
});
