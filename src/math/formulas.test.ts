import { describe, expect, it } from 'vitest';
import { findFormulas } from './formulas';

const labels = (q: string) => findFormulas(q).map((f) => f.label);

describe('formula lookup', () => {
  it('finds formulas by name', () => {
    expect(labels("what's the cosine rule?")).toEqual(['Cosine rule']);
    expect(labels('what is pythagoras')).toEqual(['Pythagoras']);
    expect(labels('Remind me of the quadratic formula')).toEqual(['Quadratic formula']);
    expect(labels('what are the suvat equations')).toHaveLength(4);
    expect(labels('product rule please')).toEqual(['Product rule']);
    expect(labels('sum to infinity')).toEqual(['Sum to infinity']);
  });
  it('finds nothing for unrelated questions', () => {
    expect(labels('what is the time')).toEqual([]);
    expect(labels('what is')).toEqual([]);
    expect(labels('hello')).toEqual([]);
  });
});
