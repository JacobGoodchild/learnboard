import { describe, expect, it } from 'vitest';
import { compile, parseGraph } from './expr';

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);

describe('expression parser', () => {
  it('handles basic arithmetic and precedence', () => {
    near(compile('1 + 2 * 3')(0), 7);
    near(compile('2^3^2')(0), 512);
    near(compile('-x^2')(3), -9);
    near(compile('(1+2)*3')(0), 9);
  });

  it('supports implicit multiplication', () => {
    near(compile('2x')(4), 8);
    near(compile('3x^2 - 2x + 1')(2), 9);
    near(compile('x(x-1)(x+2)')(2), 8);
    near(compile('2sin(x)')(Math.PI / 2), 2);
    near(compile('(x+1)(x-1)')(3), 8);
  });

  it('supports functions without brackets', () => {
    near(compile('sin x')(Math.PI / 2), 1);
    near(compile('sin 2x')(Math.PI / 4), 1);
    near(compile('ln x')(Math.E), 1);
    near(compile('sin^2 x + cos^2 x')(0.7), 1);
  });

  it('handles constants, abs and roots', () => {
    near(compile('pi')(0), Math.PI);
    near(compile('e^x')(1), Math.E);
    near(compile('2e^x')(0), 2);
    near(compile('|x - 3|')(1), 2);
    near(compile('sqrt(x)')(9), 3);
    near(compile('x^(1/3)')(-8), -2);
  });

  it('understands simple LaTeX and unicode', () => {
    near(compile('\\frac{1}{x}')(4), 0.25);
    near(compile('\\sqrt{x+1}')(8), 3);
    near(compile('x^{2}')(5), 25);
    near(compile('\\sin\\left(\\pi x\\right)')(0.5), 1);
    near(compile('2π')(0), 2 * Math.PI);
    near(compile('x²')(3), 9);
    near(compile('\\frac12 x')(4), 2);
    near(compile('\\dfrac{x}{2}')(4), 2);
    near(compile('\\log_{2} x')(8), 3);
    near(compile('\\log_2 x')(8), 3);
    near(compile('\\log_{10}(x)')(1000), 3);
    near(compile('log_3(x^2)')(9), 4);
  });

  it('parses equations', () => {
    expect(parseGraph('y = x^2').kind).toBe('y');
    near(parseGraph('f(x) = 2x + 1').fn(1), 3);
    const v = parseGraph('x = 3');
    expect(v.kind).toBe('x');
    near(v.fn(0), 3);
  });

  it('gives friendly errors', () => {
    expect(() => compile('2 +')).toThrow();
    expect(() => compile('foo(x)')).toThrow(/don't know/);
    expect(() => parseGraph('x = x + 1')).toThrow();
  });
});
