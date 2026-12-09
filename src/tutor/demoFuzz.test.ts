import { it, expect } from 'vitest';
import { createDemoBrain } from './demoBrain';
import type { TutorInput, TutorStep } from './types';

const input = (text: string): TutorInput => ({
  text,
  history: [],
  board: { page: 1, pageCount: 1, items: [], view: { x: 0, y: 0, w: 100, h: 100 } },
  snapshot: async () => '',
  signal: new AbortController().signal,
});

const msgs = [
  '', ' ', '?', 'hi', 'HELLO!!', 'solve', 'solve x', 'solve 0=0', 'solve 1=2', 'solve x=x', 'solve 2x=0',
  'solve x^2=0', 'solve x^2 = -1', 'solve x^3 = 8', 'solve 0x^2 + 2x = 4', 'solve x^2 + 2x + 1 = 0',
  'solve 3x + 2y = 7 and x - y = 1', 'solve x + y = 2, x + y = 3', 'solve x + y = 2, 2x + 2y = 4',
  'solve 2(x+1) = 6', 'solve x/2 = 3', 'solve 1/x = 2', 'solve sin x = 0', 'solve y = 2',
  'differentiate', 'differentiate 5', 'differentiate x', 'differentiate x^100', 'differentiate sin x',
  'integrate', 'integrate 0', 'integrate 1/x', 'integrate x^-1', 'integrate e^x', 'integrate 1/x^2',
  'find dy/dx for y = 3x^2', 'expand', 'expand (x+1)', 'expand (x+1)(x-1)', 'expand (x+1)^2', 'expand (x+1)^10',
  'expand (a+b)(c+d)', 'factorise', 'factorise x^2', 'factorise x^2 - 4', 'factorise x^2 + 1', 'factorise 6x^2+5x+1',
  'factorise 2x', 'factorise 0', 'plot', 'plot y=', 'plot y = 1/x', 'plot sin(x)', 'plot y = x^2 - 4',
  'what is the quadratic formula', 'formula for area of a circle', 'pythagoras', 'show me something cool',
  'give me a question', 'give me a fractions question', 'next', 'show me the answer', '42', 'x = 3', 'I give up',
  'bye', 'thanks', 'what can you do', 'help', 'animation', 'show me the unit circle', 'normal distribution',
  '\\frac{1}{2}', '$x^2$', '$$', '\\', '{', ')(', 'solve ((((', 'expand ))))', 'differentiate x^^2', 'integrate x^(1/0)',
  'solve x^2 + 0.5x - 0.5 = 0', 'solve x^2 - 3x = 0', 'solve 3(x - 2) + 4 = 2(x + 1)', 'solve (x+1)(x-3) = 0', 'solve x(x+2) = 15', 'solve -(x - 4) = 2', 'solve 3x/4 + 1 = 7', 'factorise x^2 - 3x', 'formula for the volume of a sphere', 'sohcahtoa', 'suvat', 'what is the circumference of a circle', 'plot x', 'expand -2(x - 3)', 'expand (x - 2)^3', 'solve 1e308x = 1', 'solve 99999999999x^2 + 1 = 0', 'a'.repeat(5000),
];

it('demo tutor never crashes, and never says NaN or undefined, whatever it is sent', async () => {
  const brain = createDemoBrain();
  const bad: string[] = [];
  for (const m of msgs) {
    const out: TutorStep[] = [];
    try {
      for await (const s of brain.respond(input(m))) out.push(s);
    } catch (e) {
      bad.push(`${JSON.stringify(m).slice(0, 40)} THREW ${(e as Error).message}`);
      continue;
    }
    const text = JSON.stringify(out);
    if (!out.length) bad.push(`${m.slice(0, 40)} EMPTY`);
    if (/NaN|Infinity|undefined|\[object/.test(text)) bad.push(`${m.slice(0, 40)} => ${text.slice(0, 300)}`);
  }
  expect(bad).toEqual([]);
}, 60000);
