import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { TOPICS, assignments, makeQuestion, numbers, poly, topicFromText } from './practice';

/** Small repeatable random numbers so failures can be reproduced. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const renders = (tex: string) => katex.renderToString(tex, { throwOnError: true, strict: false });

describe('practice questions', () => {
  it('writes polynomials tidily', () => {
    expect(poly([[1, 2], [-5, 1], [6, 0]])).toBe('x^{2} - 5x + 6');
    expect(poly([[-1, 2], [0, 1], [1, 0]])).toBe('-x^{2} + 1');
  });

  it('reads answers in many styles', () => {
    expect(assignments('x = 3 or x = -2').map((a) => a.value)).toEqual([3, -2]);
    expect(assignments('$x=\\frac{1}{2}$')[0].value).toBe(0.5);
    expect(numbers('(2, −3)')).toEqual([2, -3]);
    expect(numbers('3/4')).toEqual([0.75]);
  });

  it('finds topics from what the student says', () => {
    expect(topicFromText('give me a differentiation question')).toBe('differentiate');
    expect(topicFromText('practice simultaneous equations')).toBe('simultaneous');
    expect(topicFromText('hello')).toBeNull();
  });

  for (const t of TOPICS) {
    it(`${t.name}: renders, and marks its own answer right`, () => {
      const rnd = seeded(t.id.length * 97);
      for (let n = 0; n < 40; n++) {
        const q = makeQuestion(t.id, rnd);
        renders(q.latex);
        q.solution.forEach(renders);
        const last = q.solution[q.solution.length - 1];
        expect(q.check(last), `${q.latex} → ${last}`).toBe('right');
        expect(q.check('no idea')).toBe('unclear');
      }
    });
  }

  it('gives part marks and spots wrong answers', () => {
    const rnd = seeded(5);
    const q = makeQuestion('quadratic', rnd);
    const [r1, r2] = assignments(q.solution[2]).map((a) => a.value);
    expect(q.check(`x = ${r1}`)).toBe('partly');
    expect(q.check(`x = ${r1 + 100}, x = ${r2 + 100}`)).toBe('wrong');
    expect(q.check(`${r2} and ${r1}`)).toBe('right');

    const d = makeQuestion('differentiate', rnd);
    const right = d.solution.at(-1)!.split('=')[1];
    expect(d.check(`dy/dx = ${right}`)).toBe('right');
    expect(d.check(`${right} + 1`)).toBe('wrong');

    const s = makeQuestion('simultaneous', rnd);
    const [x, y] = assignments(s.solution[2]).map((a) => a.value);
    expect(s.check(`y = ${y}, x = ${x}`)).toBe('right');
    expect(s.check(`x = ${x}, y = ${y + 1}`)).toBe('partly');
  });

  it('says when an answer is right but not finished', () => {
    const rnd = seeded(11);
    for (let n = 0; n < 20; n++) {
      const e = makeQuestion('expand', rnd);
      const question = e.solution[0];
      expect(e.check(question), question).toBe('unfinished');
      expect(e.check(e.answerSaid)).toBe('right');
      expect(e.check(`${e.answerSaid.replace(/\$/g, '')} + 1`)).toBe('wrong');

      const f = makeQuestion('fractions', rnd);
      expect(f.check(f.answerSaid)).toBe('right');
      // the same amount, not simplified: double the top and bottom
      const m = /\\frac\{(\d+)\}\{(\d+)\}/.exec(f.answerSaid);
      if (m) {
        const sign = f.answerSaid.includes('-\\frac') ? '-' : '';
        expect(f.check(`${sign}${2 * +m[1]}/${2 * +m[2]}`)).toBe('unfinished');
      }
      expect(f.check('1/1000')).toBe('wrong');
      // improper answers can also be given as mixed numbers, but digits that run together are not one
      if (m && +m[1] > +m[2]) {
        const sign = f.answerSaid.includes('-\\frac') ? '-' : '';
        const w = Math.floor(+m[1] / +m[2]);
        const r = +m[1] % +m[2];
        expect(f.check(`${sign}${w} ${r}/${m[2]}`), f.answerSaid).toBe('right');
        expect(f.check(`$${sign}${w}\\frac{${r}}{${m[2]}}$`)).toBe('right');
        expect(f.check(`${sign}${w}${r}/${m[2]}`)).toBe('wrong');
      }
    }
  });

  it('marks differentiation with 1/x and root x terms', () => {
    let seen = 0;
    for (let seed = 1; seed < 80; seed++) {
      let x = seed;
      const q = makeQuestion('differentiate', () => ((x = (x * 16807) % 2147483647) / 2147483647));
      if (q.solution.length !== 3) continue;
      seen++;
      expect(q.check(q.answerSaid), q.latex).toBe('right');
      expect(q.check('dy/dx = 1'), q.latex).toBe('wrong');
    }
    expect(seen).toBeGreaterThan(10);
    // typed the way students type
    const typed = (latex: string) => latex.replace(/\\frac\{dy\}\{dx\} = /, '').replace(/\^\{([^{}]*)\}/g, '^($1)').replace(/\\frac\{(\d+)\}\{(\d+)\}/g, '($1/$2)');
    for (let seed = 1; seed < 80; seed++) {
      let x = seed;
      const q = makeQuestion('differentiate', () => ((x = (x * 16807) % 2147483647) / 2147483647));
      if (q.solution.length !== 3) continue;
      expect(q.check(typed(q.solution[2])), typed(q.solution[2])).toBe('right');
    }
  });

  it('spots a quadratic left in factorised form', () => {
    for (let seed = 1; seed < 30; seed++) {
      let x = seed;
      const q = makeQuestion('quadratic', () => ((x = (x * 16807) % 2147483647) / 2147483647));
      const fac = q.solution[1];
      expect(q.check(fac), fac).toBe('unfinished');
      expect(q.check(q.solution[2])).toBe('right');
    }
  });

  it('finds the new topics', () => {
    expect(topicFromText('can I practise expanding brackets')).toBe('expand');
    expect(topicFromText('fractions please')).toBe('fractions');
    expect(topicFromText('a question on indices')).toBe('indices');
    expect(topicFromText('solve a linear equation')).toBe('linear');
    expect(topicFromText('quadratic equation')).toBe('quadratic');
  });
});
