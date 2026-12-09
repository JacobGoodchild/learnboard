import { describe, expect, it } from 'vitest';
import { clock } from './timer';

describe('countdown timer', () => {
  it('shows minutes and seconds, rounding up', () => {
    expect(clock(600)).toBe('10:00');
    expect(clock(59.2)).toBe('1:00');
    expect(clock(61)).toBe('1:01');
    expect(clock(0.4)).toBe('0:01');
    expect(clock(0)).toBe('0:00');
    expect(clock(-5)).toBe('0:00');
  });
});
