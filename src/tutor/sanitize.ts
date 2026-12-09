import type { BoardAction, Place, Pt, Rect } from './types';

/**
 * Brains are pluggable and AI output is unpredictable, so every board action is checked and
 * tidied before it runs. Fields of the wrong type are dropped (or fixed where the meaning is
 * clear, like a single expression instead of a list); an action missing what it needs is skipped.
 */

const LIMIT = 1e6;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function str(v: unknown): string | undefined {
  if (typeof v === 'string') return v;
  if (fin(v)) return String(v);
  return undefined;
}
const text = (v: unknown) => {
  const s = str(v);
  return s && s.trim() ? s : undefined;
};
function num(v: unknown, lo: number, hi: number): number | undefined {
  if (typeof v === 'string' && v.trim() && Number.isFinite(+v)) v = +v;
  return fin(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
}
function pt(v: unknown): Pt | undefined {
  if (!isObj(v)) return undefined;
  const x = num(v.x, -LIMIT, LIMIT);
  const y = num(v.y, -LIMIT, LIMIT);
  return x === undefined || y === undefined ? undefined : { x, y };
}
function rect(v: unknown): Rect | undefined {
  const p = pt(v);
  if (!p || !isObj(v)) return undefined;
  const w = num(v.w, 0, LIMIT);
  const h = num(v.h, 0, LIMIT);
  return w && h ? { ...p, w, h } : undefined;
}
function place(v: unknown): Place | undefined {
  if (!isObj(v)) return undefined;
  const out: Place = {};
  const x = num(v.x, -LIMIT, LIMIT);
  const y = num(v.y, -LIMIT, LIMIT);
  if (x !== undefined) out.x = x;
  if (y !== undefined) out.y = y;
  if (text(v.below)) out.below = text(v.below);
  if (text(v.rightOf)) out.rightOf = text(v.rightOf);
  return Object.keys(out).length ? out : undefined;
}
function color(v: unknown): string | undefined {
  const s = str(v)?.trim();
  return s && /^(#[0-9a-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%/-]+\))$/i.test(s) ? s : undefined;
}
function range(v: unknown): [number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 2) return undefined;
  const a = num(v[0], -LIMIT, LIMIT);
  const b = num(v[1], -LIMIT, LIMIT);
  return a !== undefined && b !== undefined && a < b ? [a, b] : undefined;
}
function oneOf<T extends string>(v: unknown, list: readonly T[]): T | undefined {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined;
}

/** Drop keys whose value is undefined, so optional fields stay truly optional. */
function tidy(o: BoardAction): BoardAction {
  const r = o as unknown as Record<string, unknown>;
  for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
  return o;
}

export function cleanAction(raw: unknown): BoardAction | null {
  if (!isObj(raw)) return null;
  const a = raw;
  const id = text(a.id);
  const at = place(a.at);
  const c = color(a.color);
  switch (a.type) {
    case 'write_latex': {
      const latex = text(a.latex);
      return latex ? tidy({ type: 'write_latex', latex, at, color: c, size: num(a.size, 8, 200), id }) : null;
    }
    case 'write_text': {
      const t = text(a.text);
      return t ? tidy({ type: 'write_text', text: t, at, color: c, size: num(a.size, 8, 200), id }) : null;
    }
    case 'draw_shape': {
      const from = pt(a.from);
      const to = pt(a.to);
      if (!from || !to) return null;
      const shape = oneOf(a.shape, ['line', 'arrow', 'rect', 'ellipse', 'triangle'] as const) ?? 'line';
      return tidy({ type: 'draw_shape', shape, from, to, color: c, dashed: a.dashed === true ? true : undefined, id });
    }
    case 'draw_arrow_between': {
      const from = text(a.from);
      const to = text(a.to);
      return from && to ? tidy({ type: 'draw_arrow_between', from, to, color: c, label: text(a.label) }) : null;
    }
    case 'highlight': {
      const target = text(a.target) ?? rect(a.target);
      if (!target) return null;
      const style = oneOf(a.style, ['circle', 'box', 'underline', 'highlight'] as const);
      return tidy({ type: 'highlight', target, style, color: c });
    }
    case 'sticky_note': {
      const t = text(a.text);
      return t ? tidy({ type: 'sticky_note', text: t, at, color: c, id }) : null;
    }
    case 'plot': {
      const list = Array.isArray(a.expressions) ? a.expressions : [a.expressions];
      const expressions = list.map(text).filter((s): s is string => !!s).slice(0, 6);
      if (!expressions.length) return null;
      return tidy({
        type: 'plot', expressions, at, xRange: range(a.xRange), yRange: range(a.yRange),
        points: a.points === true ? true : undefined, id,
      });
    }
    case 'insert_animation': {
      const animation = text(a.animation);
      if (!animation) return null;
      let params: Record<string, number> | undefined;
      if (isObj(a.params)) {
        params = {};
        for (const [k, v] of Object.entries(a.params)) {
          const n = num(v, -LIMIT, LIMIT);
          if (n !== undefined) params[k] = n;
        }
      }
      return tidy({ type: 'insert_animation', animation, params, at, id });
    }
    case 'point_at': {
      const target = text(a.target) ?? pt(a.target);
      return target ? { type: 'point_at', target } : null;
    }
    case 'focus': {
      const target = text(a.target) ?? rect(a.target);
      return target ? { type: 'focus', target } : null;
    }
    case 'clear_page':
      return { type: 'clear_page' };
    case 'new_page':
      return tidy({ type: 'new_page', background: oneOf(a.background, ['plain', 'squares', 'dots', 'graph'] as const) });
    case 'goto_page': {
      const index = num(a.index, 0, 999);
      return index === undefined ? null : { type: 'goto_page', index: Math.round(index) };
    }
    default:
      return null;
  }
}
