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
      expect(chips[0], tex).toContain(word);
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
