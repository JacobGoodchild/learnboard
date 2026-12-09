import { describe, expect, it } from 'vitest';
import { cleanAction } from './sanitize';

describe('cleanAction', () => {
  it('passes good actions through unchanged', () => {
    const good = [
      { type: 'write_latex', latex: 'x^2', at: { below: 'last' }, color: '#123456', id: 'a' },
      { type: 'plot', expressions: ['y = x'], xRange: [-5, 5], points: true },
      { type: 'highlight', target: { x: 1, y: 2, w: 3, h: 4 }, style: 'circle' },
      { type: 'insert_animation', animation: 'timer', params: { minutes: 5 } },
      { type: 'goto_page', index: 2 },
      { type: 'clear_page' },
      { type: 'focus', target: 'all' },
    ];
    for (const a of good) expect(cleanAction(a)).toEqual(a);
  });
  it('skips actions missing what they need', () => {
    for (const a of [
      null, 'write', [], { type: 'nonsense' }, { type: 'write_latex' }, { type: 'write_latex', latex: '  ' },
      { type: 'write_text', text: {} }, { type: 'plot' }, { type: 'plot', expressions: [] }, { type: 'insert_animation' },
      { type: 'focus' }, { type: 'goto_page' }, { type: 'point_at', target: { x: 'a' } }, { type: 'sticky_note', text: null },
    ]) expect(cleanAction(a)).toBeNull();
  });
  it('fixes or drops fields of the wrong type', () => {
    expect(cleanAction({ type: 'plot', expressions: 'y = x^2', xRange: [5, -5], id: [] })).toEqual({ type: 'plot', expressions: ['y = x^2'] });
    expect(cleanAction({ type: 'write_text', text: 42, size: 'big', color: 'url(javascript:1)', at: { x: 'a', below: 3 } }))
      .toEqual({ type: 'write_text', text: '42', at: { below: '3' } });
    expect(cleanAction({ type: 'new_page', background: {} })).toEqual({ type: 'new_page' });
    expect(cleanAction({ type: 'goto_page', index: 1e12 })).toEqual({ type: 'goto_page', index: 999 });
    expect(cleanAction({ type: 'insert_animation', animation: 'timer', params: { minutes: '7', x: null } }))
      .toEqual({ type: 'insert_animation', animation: 'timer', params: { minutes: 7 } });
  });
});
