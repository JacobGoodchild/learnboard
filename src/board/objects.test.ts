import { describe, expect, it } from 'vitest';
import * as objects from './objects';

describe('board objects', () => {
  it('every object type saves who wrote it, its id and its kind', () => {
    const classes = Object.values(objects).filter((v: any) => typeof v === 'function' && Array.isArray(v.customProperties));
    expect(classes.length).toBeGreaterThan(5);
    for (const c of classes as any[]) {
      for (const p of ['oid', 'kind', 'author', 'locked']) expect(c.customProperties, c.name).toContain(p);
    }
  });
});
