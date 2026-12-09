import { describe, expect, it } from 'vitest';
import { createDemoBrain } from './demoBrain';
import { TOPICS, assignments, topicLabel } from './practice';
import type { TutorInput, TutorStep } from './types';

const input = (text: string): TutorInput => ({
  text,
  history: [],
  board: { page: 1, pageCount: 1, items: [], view: { x: 0, y: 0, w: 100, h: 100 } },
  snapshot: async () => '',
  signal: new AbortController().signal,
});

async function turn(brain: ReturnType<typeof createDemoBrain>, text: string) {
  const out: TutorStep[] = [];
  for await (const s of brain.respond(input(text))) out.push(s);
  return out;
}

const said = (steps: TutorStep[]) => steps.flatMap((s) => ('say' in s ? [s.say] : [])).join(' ');

describe('demo tutor practice', () => {
  it('sets, marks and summarises practice questions', async () => {
    const brain = createDemoBrain();
    const q = await turn(brain, 'give me a quadratic question');
    const latex = q.flatMap((s) => ('action' in s && s.action.type === 'write_latex' ? [s.action.latex] : []))[0];
    expect(latex).toMatch(/^\\text\{Solve \}/);
    // solve it from the board text: x^2 + bx + c = 0
    const m = /x\^\{2\}(?: ([+-]) (\d*)x)?(?: ([+-]) (\d+))? = 0/.exec(latex)!;
    const b = m[1] ? (m[1] === '-' ? -1 : 1) * (m[2] ? +m[2] : 1) : 0;
    const c = m[3] ? (m[3] === '-' ? -1 : 1) * +m[4] : 0;
    const d = Math.sqrt(b * b - 4 * c);
    expect(said(await turn(brain, `x = ${(-b + d) / 2} or x = ${(-b - d) / 2}`))).toMatch(/right|Spot on|Correct/);

    await turn(brain, 'another one');
    const reveal = await turn(brain, 'show me the answer');
    expect(reveal.some((s) => 'action' in s && s.action.type === 'write_latex')).toBe(true);
    expect(assignments(said(reveal).replace(/\$/g, '')).length).toBeGreaterThan(0);

    const summary = await brain.summarise!([{ role: 'user', text: 'hi' }]);
    expect(summary).toContain('2 questions on solving quadratics; 1 answered correctly, 1 of them first time.');
  });

  it('answers "Ask the tutor" about selected maths with a similar practice question', async () => {
    const brain = createDemoBrain();
    const cases: [string, string][] = [
      ['x^2 - 5x + 6 = 0', 'quadratic'],
      ['\\int_0^2 3x\\,dx', 'integration'],
      ['(x + 3)(x - 2)', 'expanding'],
      ['2^{x+1} = 16', 'indices'],
      ['3x + 4 = 19', 'linear'],
    ];
    for (const [tex, word] of cases) {
      const steps = await turn(brain, `Can you help me with $${tex}$?`);
      expect(said(steps)).toContain(tex);
      const chips = steps.flatMap((s) => ('suggest' in s ? s.suggest : []));
      expect(chips.join(' | '), tex).toContain(word);
    }
  });

  it('offers every topic, and each choice sets a question on it', async () => {
    const brain = createDemoBrain();
    const chips = (await turn(brain, 'A different topic')).flatMap((s) => ('suggest' in s ? s.suggest : []));
    expect(chips.length).toBe(TOPICS.length);
    for (const [i, chip] of chips.entries()) {
      await turn(brain, chip);
      const summary = await brain.summarise!([]);
      expect(summary, chip).toContain(topicLabel(TOPICS[i].id));
    }
  });
});

describe('demo tutor with a question on the go', () => {
  it('treats a new request as a request, not a wrong answer', async () => {
    const brain = createDemoBrain();
    await turn(brain, 'give me a fractions question');
    const r = said(await turn(brain, 'plot y = 2x + 1'));
    expect(r).not.toMatch(/Not quite/);
    expect(said(await turn(brain, 'integrate 2x'))).not.toMatch(/Not quite|The answer is/);
    expect(said(await turn(brain, 'x = 3'))).toMatch(/Not quite|couldn|fraction/i);
  });
  it('"next" gives another question', async () => {
    const brain = createDemoBrain();
    await turn(brain, 'give me an indices question');
    const r = await turn(brain, 'next');
    expect(r.some((s) => 'action' in s && s.action.type === 'write_latex')).toBe(true);
  });
});

describe('demo tutor calculus', () => {
  it('differentiates and integrates polynomials on the board', async () => {
    const brain = createDemoBrain();
    const d = await turn(brain, 'differentiate 3x^2 - 4x + 1');
    const tex = (st: TutorStep[]) => st.flatMap((s) => ('action' in s && s.action.type === 'write_latex' ? [s.action.latex] : []));
    expect(tex(d).at(-1)).toBe('\\frac{dy}{dx} = 6x - 4');
    const i = await turn(brain, 'Integrate x^3 + 2');
    expect(tex(i).at(-1)).toBe('= \\frac{1}{4}x^{4} + 2x + c');
    expect(tex(await turn(brain, 'find dy/dx for y = x^3 - 2x')).at(-1)).toBe('\\frac{dy}{dx} = 3x^{2} - 2');
    expect(tex(await turn(brain, 'what is dy/dx when y = 5x^2')).at(-1)).toBe('\\frac{dy}{dx} = 10x');
    expect(tex(await turn(brain, 'differentiate 3/x + √x')).at(-1)).toBe('\\frac{dy}{dx} = \\frac{1}{2}x^{-\\frac{1}{2}} - 3x^{-2}');
    expect(tex(await turn(brain, 'integrate 2/x')).at(-1)).toBe('= 2\\ln|x| + c');
    // something it can't do still gets a sensible reply
    expect(said(await turn(brain, 'integrate sin(x)'))).toMatch(/only differentiate and integrate powers of x.*AI tutor/);
  });
});

describe('demo tutor small talk', () => {
  it('greets and says goodbye warmly', async () => {
    const brain = createDemoBrain();
    expect(said(await turn(brain, 'Hello!'))).toMatch(/Hello/);
    expect(said(await turn(brain, 'ok bye'))).toMatch(/End lesson/);
  });
});

describe('demo tutor formula lookup', () => {
  it('writes a formula from the formula sheet', async () => {
    const brain = createDemoBrain();
    const r = await turn(brain, "What's the cosine rule?");
    expect(r.some((s) => 'action' in s && s.action.type === 'write_latex' && s.action.latex.includes('\\cos A'))).toBe(true);
    expect(said(await turn(brain, 'what is pythagoras'))).toMatch(/Pythagoras' theorem/);
  });
});

describe('demo tutor solving', () => {
  it('solves equations step by step', async () => {
    const brain = createDemoBrain();
    const tex = (st: TutorStep[]) => st.flatMap((s) => ('action' in s && s.action.type === 'write_latex' ? [s.action.latex] : []));
    const r = await turn(brain, 'Solve x^2 - 5x + 6 = 0');
    expect(tex(r)).toContain('(x - 2)(x - 3) = 0');
    expect(said(r)).toMatch(/\$x = 2 .*or.* x = 3\$/);
    const chips = r.flatMap((s) => ('suggest' in s ? s.suggest : []));
    expect(chips[0]).toBe('Plot y = x^2 - 5x + 6');
    const plot = await turn(brain, chips[0]);
    expect(plot.some((s) => 'action' in s && s.action.type === 'plot' && s.action.points)).toBe(true);
    expect(said(plot)).toContain('crosses the x axis where y is zero: $x = 2 \\ \\text{or}\\ x = 3$');
    expect(said(await turn(brain, 'plot y = x^2 + 1'))).toMatch(/never crosses/);
    expect(said(await turn(brain, 'solve 3x + 5 = 20'))).toMatch(/x = 5/);
    expect(said(await turn(brain, 'Can you solve the equation 4x - 1 = 11 for x?'))).toMatch(/x = 3/);
    expect(said(await turn(brain, 'find x when 2x = 9'))).toContain('\\frac{9}{2}');
    expect(said(await turn(brain, 'solve 2x + y = 7 and x - y = 2'))).toContain('$x = 3, \\; y = 1$');
    // while a practice question is on the go, "solve …" is a request, not an answer
    await turn(brain, 'give me a fractions question');
    expect(said(await turn(brain, 'solve 2x = 7'))).toContain('$x = \\frac{7}{2}$');
  });
});

describe('demo tutor summary', () => {
  it('lists what was covered', async () => {
    const brain = createDemoBrain();
    await turn(brain, 'solve 3x + 5 = 20');
    await turn(brain, 'differentiate x^3');
    await turn(brain, "what's the sine rule?");
    const s = await brain.summarise!([{ role: 'user', text: 'x' }]);
    expect(s).toContain('We solved $3x + 5 = 20$, differentiated $x^{3}$ and looked up the sine rule.');
  });
});

describe('demo tutor: Ask tutor about a selected equation', () => {
  const ask = (latex: string): TutorInput => ({
    ...input(`Can you help me with $${latex}$?`),
    board: { page: 1, pageCount: 1, items: [{ id: 'a', kind: 'math', author: 'user', content: latex, rect: { x: 0, y: 0, w: 10, h: 10 }, selected: true }], view: { x: 0, y: 0, w: 100, h: 100 } },
  });
  const run = async (brain: ReturnType<typeof createDemoBrain>, i: TutorInput) => {
    const out: TutorStep[] = [];
    for await (const s of brain.respond(i)) out.push(s);
    return out;
  };
  it('solves a selected equation', async () => {
    const r = await run(createDemoBrain(), ask('x^{2} - 5x + 6 = 0'));
    expect(said(r)).toMatch(/\$x = 2 .*x = 3\$/);
  });
  it('offers to differentiate a selected expression', async () => {
    const r = await run(createDemoBrain(), ask('3x^{2} - 4x'));
    const chips = r.flatMap((s) => ('suggest' in s ? s.suggest : []));
    expect(chips).toEqual(['Factorise 3x^2 - 4x', 'Differentiate 3x^2 - 4x', 'Integrate 3x^2 - 4x', 'Plot y = 3x^2 - 4x']);
  });
  it('offers to expand selected brackets', async () => {
    const r = await run(createDemoBrain(), ask('(x + 3)(x - 2)'));
    const chips = r.flatMap((s) => ('suggest' in s ? s.suggest : []));
    expect(chips[0]).toBe('Expand (x + 3)(x - 2)');
  });
});

describe('demo tutor algebra', () => {
  it('expands and factorises with working', async () => {
    const brain = createDemoBrain();
    const tex = (st: TutorStep[]) => st.flatMap((s) => ('action' in s && s.action.type === 'write_latex' ? [s.action.latex] : []));
    const e = await turn(brain, 'Expand (x + 3)(x - 2)');
    expect(tex(e).at(-1)).toBe('= x^{2} + x - 6');
    const chips = e.flatMap((s) => ('suggest' in s ? s.suggest : []));
    expect(chips[1]).toBe('Factorise x^2 + x - 6');
    expect(tex(await turn(brain, chips[1])).at(-1)).toBe('= (x + 3)(x - 2)');
    expect(said(await turn(brain, 'factorise x^2 + x + 1'))).toMatch(/doesn't factorise/);
  });
  it('gives a hint, then a step, then stops short of the answer', async () => {
    const brain = createDemoBrain();
    await turn(brain, 'give me a quadratic question');
    const h1 = await turn(brain, 'how');
    expect(h1.some((s) => 'action' in s && s.action.type === 'sticky_note')).toBe(true);
    const h2 = await turn(brain, "I don't get it");
    expect(h2.some((s) => 'action' in s && s.action.type === 'write_latex' && /\)\(|\)\^2/.test(s.action.latex))).toBe(true);
    const h3 = await turn(brain, 'another hint');
    expect(said(h3)).toMatch(/giving you the answer/);
    expect(h3.some((s) => 'action' in s && s.action.type === 'write_latex')).toBe(false);
  });
  it('works out definite integrals, typed or spoken', async () => {
    const brain = createDemoBrain();
    const last = (steps: TutorStep[]) => steps.flatMap((s) => ('action' in s && s.action.type === 'write_latex' ? [s.action.latex] : [])).at(-1);
    expect(last(await turn(brain, 'integrate 3x^2 from 0 to 2'))).toBe('= 8');
    expect(last(await turn(brain, 'integrate x^2 - 4 between -2 and 2'))).toBe('= -\\frac{32}{3}');
    expect(last(await turn(brain, '$\\int_{0}^{2} 3x^{2} \\, dx$'))).toBe('= 8');
    expect(last(await turn(brain, 'integrate 1/x^2 from 1 to 2'))).toBe('= \\frac{1}{2}');
  });
});

describe('why after a worked answer', () => {
  it('explains the method it last used', async () => {
    const b = createDemoBrain();
    await turn(b, 'solve 2x + 3 = 11');
    expect(said(await turn(b, 'why'))).toMatch(/balance/);
    await turn(b, 'differentiate x^3');
    expect(said(await turn(b, "I don't get it"))).toMatch(/power down/);
    await turn(b, 'solve x^2 - 5x + 6 = 0');
    expect(said(await turn(b, 'explain'))).toMatch(/multiply to make zero/);
  });
});

describe('"Check my answer" chip', () => {
  it('checks the board, never gives the answer away', async () => {
    const b = createDemoBrain();
    await turn(b, 'Give me a practice question');
    const out = said(await turn(b, 'Check my answer'));
    expect(out).toMatch(/can't see any working/);
    expect(out).not.toMatch(/answer is|working is/i);
  });
});
