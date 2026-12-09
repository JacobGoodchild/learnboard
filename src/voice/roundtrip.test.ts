import { expect, it } from 'vitest';
import { TOPICS, makeQuestion } from '../tutor/practice';
import { speakable } from './mathSpeech';
import { mathsInSpeech } from './spokenMaths';
it('every practice answer, said out loud, is still marked right', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const fails: string[] = [];
  let n = 0;
  for (const t of TOPICS) for (let i = 0; i < 25; i++) {
    const q = makeQuestion(t.id, rnd);
    const words = speakable(q.answerSaid);
    const back = mathsInSpeech(words);
    n++;
    const v = q.check(back);
    if (v !== 'right') fails.push(`${t.id}: ${q.answerSaid} -> "${words}" -> ${back} => ${v}`);
  }
  expect(n).toBe(250);
  expect(fails).toEqual([]);
});
