import { describe, expect, it } from 'vitest';
import { groupIntoLines, type Box } from './lines';

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const group = (boxes: Box[]) => groupIntoLines(boxes, (b) => b).map((l) => l.length);

describe('grouping handwriting into lines', () => {
  it('keeps the characters of one line together', () => {
    // "x + 3 = 5" written left to right
    expect(group([box(0, 0, 30, 40), box(45, 10, 25, 25), box(85, 0, 25, 40), box(125, 12, 25, 15), box(165, 0, 25, 40)])).toEqual([5]);
  });

  it('separates lines written underneath each other', () => {
    const line1 = [box(0, 0, 30, 40), box(45, 0, 30, 40)];
    const line2 = [box(0, 70, 30, 40), box(45, 70, 30, 40)];
    expect(group([...line2, ...line1])).toEqual([2, 2]);
    const lines = groupIntoLines([...line2, ...line1], (b) => b);
    expect(lines[0][0].y).toBe(0); // top line first
  });

  it('keeps a stacked fraction together', () => {
    // numerator, bar, denominator
    expect(group([box(20, 0, 15, 35), box(0, 42, 60, 4), box(15, 52, 30, 35)])).toEqual([3]);
  });
});
