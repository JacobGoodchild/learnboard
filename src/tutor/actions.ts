import { FabricObject, Point, Rect as FabricRect } from 'fabric';
import { equationFacts, plainFromTex } from './polyCalc';
import { solveWithBrackets } from './algebra';
import { cleanAction } from './sanitize';
import type { Board } from '../board/board';
import { GraphObject, InkStroke, LineShape, MathObject, StickyNote, EmbedObject } from '../board/objects';
import { inkColorFor } from '../board/paper';
import { sleep } from '../core/events';
import { nice } from '../math/keypoints';
import { repairTex } from '../math/tex';
import type { BoardAction, BoardSummary, Place, Pt, Rect } from './types';

export interface ActionHooks {
  newPage: (background?: string) => Promise<void>;
  gotoPage: (index: number) => Promise<void>;
  clearPage: () => void;
  insertAnimation: (id: string, params: Record<string, number> | undefined, at: Pt) => Promise<FabricObject | null>;
  pageInfo: () => { index: number; count: number };
  /** Should the view follow what the tutor writes? (default yes) */
  follow?: () => boolean;
  /** Called when the tutor writes somewhere the student can't currently see. */
  offscreen?: (r: Rect) => void;
}

const TUTOR_BLUE = '#2f6fd6';
const HIGHLIGHT = '#d6453d';

/** Carries out board actions for the tutor, with simple automatic layout. */
export class TutorHands {
  private ids = new Map<string, FabricObject>();
  private last: FabricObject | null = null;
  private cursor: Pt | null = null;

  constructor(private board: Board, private hooks: ActionHooks) {}

  /** Forget layout state (e.g. after switching page). */
  resetLayout() {
    this.cursor = null;
    this.last = null;
  }

  private find(ref: string): FabricObject | null {
    if (ref === 'last') return this.last;
    if (this.ids.has(ref)) {
      const o = this.ids.get(ref)!;
      if (this.board.canvas.getObjects().includes(o)) return o;
    }
    return this.board.canvas.getObjects().find((o) => o.oid === ref) ?? null;
  }

  private rectOf(o: FabricObject): Rect {
    const r = o.getBoundingRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  /** Resolve a Place to a top-left point. */
  private place(at: Place | undefined): Pt {
    const view = this.board.visibleRect();
    const z = this.board.canvas.getZoom();
    if (at && typeof at.x === 'number' && typeof at.y === 'number') return { x: at.x, y: at.y };
    if (at?.below) {
      const o = this.find(at.below);
      if (o) {
        const r = this.rectOf(o);
        return { x: r.x, y: r.y + r.h + 24 };
      }
    }
    if (at?.rightOf) {
      const o = this.find(at.rightOf);
      if (o) {
        const r = this.rectOf(o);
        return { x: r.x + r.w + 40, y: r.y };
      }
    }
    if (this.cursor) return { ...this.cursor };
    // start of a fresh layout: leave room for the tool rail on the left and tiles on the right
    const content = this.board.contentBounds();
    const left = view.x + 90 / z;
    if (content && content.y + content.h > view.y && content.y + content.h < view.y + view.h - 120 / z) {
      return { x: left, y: content.y + content.h + 32 };
    }
    return { x: left, y: view.y + 80 / z };
  }

  /**
   * Nudge something the tutor is about to add clear of what's already there: further right for
   * "right of" placements, otherwise further down. Returns true if it moved.
   */
  private makeRoom(o: FabricObject, at: Place | undefined): boolean {
    if (at && typeof at.x === 'number' && typeof at.y === 'number') return false; // an exact spot was asked for
    const dir = at?.rightOf ? 'right' : 'down';
    const others = this.board.canvas.getObjects().filter((x) => x !== o && x.visible !== false);
    let moved = false;
    for (let i = 0; i < 25; i++) {
      o.setCoords();
      const r = this.rectOf(o);
      const hit = others.find((x) => {
        const q = this.rectOf(x);
        return r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y;
      });
      if (!hit) break;
      const q = this.rectOf(hit);
      const to = dir === 'right' ? new Point(q.x + q.w + 32, r.y) : new Point(r.x, q.y + q.h + 24);
      o.setPositionByOrigin(to, 'left', 'top');
      moved = true;
    }
    o.setCoords();
    return moved;
  }

  private advance(o: FabricObject) {
    const r = this.rectOf(o);
    this.cursor = { x: r.x, y: r.y + r.h + 26 };
    this.last = o;
    const area = { x: r.x, y: r.y, w: r.w, h: r.h + 40 };
    if (this.hooks.follow?.() ?? true) this.board.ensureVisible(area);
    else {
      const v = this.board.visibleRect();
      const seen = r.x < v.x + v.w && r.x + r.w > v.x && r.y < v.y + v.h && r.y + r.h > v.y;
      if (!seen) this.hooks.offscreen?.(area);
    }
  }

  private register(o: FabricObject, id?: string) {
    o.author = 'tutor';
    if (id) this.ids.set(id, o);
  }

  /** If the view follows the tutor, glide to where something is about to appear, before it's written. */
  private bringIntoView(o: FabricObject) {
    if (!(this.hooks.follow?.() ?? true)) return;
    o.setCoords();
    const r = this.rectOf(o);
    this.board.ensureVisible({ x: r.x, y: r.y, w: r.w, h: r.h + 40 });
  }

  private async fadeIn(o: FabricObject) {
    this.bringIntoView(o);
    const target = o.opacity ?? 1;
    o.opacity = 0;
    this.board.canvas.add(o);
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
      o.opacity = (target * i) / steps;
      this.board.canvas.requestRenderAll();
      await sleep(28);
    }
  }

  /** Maths appears left to right, as if being written (a quick fade if the device asks for less motion). */
  private async writeIn(o: FabricObject) {
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return this.fadeIn(o);
    this.bringIntoView(o);
    const w = o.width ?? 0;
    const hh = o.height ?? 0;
    const clip = new FabricRect({ left: -w / 2, top: -hh / 2, width: 0, height: hh, originX: 'left', originY: 'top' });
    o.clipPath = clip;
    this.board.canvas.add(o);
    // about as long as a confident hand takes: wider maths takes longer, within limits
    const ms = Math.max(280, Math.min(1100, (o.getScaledWidth() || w) * 2.2));
    const start = performance.now();
    try {
      for (;;) {
        const t = Math.min(1, (performance.now() - start) / ms);
        clip.set({ width: w * (1 - (1 - t) ** 2) });
        o.set('dirty', true);
        this.board.canvas.requestRenderAll();
        if (t >= 1) break;
        await sleep(16);
      }
    } finally {
      o.clipPath = undefined;
      o.set('dirty', true);
      this.board.canvas.requestRenderAll();
    }
  }

  private get ink() {
    return inkColorFor(this.board.paper);
  }

  async run(raw: BoardAction): Promise<void> {
    const a = cleanAction(raw);
    if (!a) {
      console.warn('Skipped a tutor board action that could not be understood:', raw);
      return;
    }
    const b = this.board;
    switch (a.type) {
      case 'write_latex': {
        const p = this.place(a.at);
        const color = a.color ?? this.ink;
        let obj: MathObject;
        try {
          obj = await MathObject.create(a.latex, { color, size: a.size ?? 32 });
        } catch {
          try {
            obj = await MathObject.create(repairTex(a.latex), { color, size: a.size ?? 32 });
          } catch {
            // still broken: show the working as text rather than lose it
            const tb = b.addText(a.latex, p.x, p.y, false, { color, fontSize: 22, width: 520, author: 'tutor' });
            this.register(tb, a.id);
            this.advance(tb);
            break;
          }
        }
        obj.setPositionByOrigin(new Point(p.x, p.y), 'left', 'top');
        this.makeRoom(obj, a.at);
        this.register(obj, a.id);
        await this.writeIn(obj);
        this.advance(obj);
        break;
      }
      case 'write_text': {
        const p = this.place(a.at);
        const tb = b.addText(a.text, p.x, p.y, false, { color: a.color ?? this.ink, fontSize: a.size ?? 24, width: 520, author: 'tutor' });
        this.register(tb, a.id);
        this.advance(tb);
        break;
      }
      case 'sticky_note': {
        const p = this.place(a.at);
        const note = new StickyNote(a.text, { noteColor: a.color ?? '#fde68a', author: 'tutor' });
        note.setPositionByOrigin(new Point(p.x + 16, p.y + 16), 'left', 'top');
        this.makeRoom(note, a.at);
        this.register(note, a.id);
        await this.fadeIn(note);
        this.advance(note);
        break;
      }
      case 'draw_shape': {
        const shape = b.makeShape(a.shape, a.from.x, a.from.y, a.to.x, a.to.y, { color: a.color ?? TUTOR_BLUE, width: 3, dashed: a.dashed });
        if (!shape) break;
        this.register(shape, a.id);
        await this.fadeIn(shape);
        this.last = shape;
        break;
      }
      case 'draw_arrow_between': {
        const from = this.find(a.from);
        const to = this.find(a.to);
        if (!from || !to) break;
        const r1 = this.rectOf(from);
        const r2 = this.rectOf(to);
        const c1 = { x: r1.x + r1.w / 2, y: r1.y + r1.h / 2 };
        const c2 = { x: r2.x + r2.w / 2, y: r2.y + r2.h / 2 };
        const e1 = edgePoint(r1, c2, 10);
        const e2 = edgePoint(r2, c1, 10);
        const arrow = LineShape.between(e1.x, e1.y, e2.x, e2.y, { stroke: a.color ?? TUTOR_BLUE, strokeWidth: 3, arrowEnd: true, author: 'tutor' });
        await this.fadeIn(arrow);
        break;
      }
      case 'highlight': {
        const r = typeof a.target === 'string' ? (this.find(a.target) ? this.rectOf(this.find(a.target)!) : null) : a.target;
        if (!r) break;
        await this.drawMark(r, a.style ?? 'circle', a.color);
        break;
      }
      case 'plot': {
        const p = this.place(a.at);
        const g = new GraphObject({
          width: 460,
          height: 340,
          fns: a.expressions.map((expr, i) => ({ expr, color: [TUTOR_BLUE, HIGHLIGHT, '#2f9a5a', '#7c4dd6'][i % 4] })),
          xMin: a.xRange?.[0] ?? -5,
          xMax: a.xRange?.[1] ?? 5,
          yMin: a.yRange?.[0] ?? -5,
          yMax: a.yRange?.[1] ?? 5,
          axisColor: this.ink,
          gridColor: b.paper === 'dark' ? 'rgba(200, 215, 235, 0.14)' : 'rgba(80, 100, 130, 0.16)',
        });
        // key points help, but a wiggly curve with a dozen labels doesn't
        if (a.points) g.showPoints = g.keyPoints().length <= 7;
        g.setPositionByOrigin(new Point(p.x, p.y), 'left', 'top');
        this.makeRoom(g, a.at);
        this.register(g, a.id);
        await this.fadeIn(g);
        this.advance(g);
        break;
      }
      case 'insert_animation': {
        const p = this.place(a.at);
        const obj = await this.hooks.insertAnimation(a.animation, a.params, p);
        if (obj) {
          if (this.makeRoom(obj, a.at)) {
            this.board.canvas.requestRenderAll();
            this.board.commit();
          }
          this.register(obj, a.id);
          this.advance(obj);
        }
        break;
      }
      case 'point_at': {
        let pt: Pt | null = null;
        if (typeof a.target === 'string') {
          const o = this.find(a.target);
          if (o) {
            const r = this.rectOf(o);
            pt = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
          }
        } else pt = a.target;
        if (pt) b.pointAt(pt.x, pt.y);
        break;
      }
      case 'focus': {
        if (a.target === 'all') b.fitToContent();
        else if (typeof a.target === 'string') {
          const o = this.find(a.target);
          if (o) b.showRect(this.rectOf(o), true, 1.3, 120);
        } else b.showRect(a.target, true, 1.3, 80);
        break;
      }
      case 'clear_page':
        this.hooks.clearPage();
        this.resetLayout();
        break;
      case 'new_page':
        await this.hooks.newPage(a.background);
        this.resetLayout();
        break;
      case 'goto_page':
        await this.hooks.gotoPage(a.index);
        this.resetLayout();
        break;
    }
    b.commit();
  }

  /** Hand-drawn circle / box / underline / highlight, drawn progressively. */
  private async drawMark(r: Rect, style: 'circle' | 'box' | 'underline' | 'highlight', color?: string) {
    const pad = 12;
    const pts: number[] = [];
    const wobble = (i: number) => Math.sin(i * 1.7) * 1.4 + Math.sin(i * 0.53) * 1.8;
    if (style === 'circle') {
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const rx = r.w / 2 + pad + 6;
      const ry = r.h / 2 + pad;
      const n = 64;
      const start = -2.2;
      for (let i = 0; i <= n * 1.08; i++) {
        const t = start + (i / n) * Math.PI * 2;
        const k = 1 + (i / n) * 0.04;
        pts.push(cx + Math.cos(t) * rx * k + wobble(i), cy + Math.sin(t) * ry * k + wobble(i + 3), 0.5);
      }
    } else if (style === 'box') {
      const x0 = r.x - pad;
      const y0 = r.y - pad;
      const x1 = r.x + r.w + pad;
      const y1 = r.y + r.h + pad;
      const corners = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0 + 2],
      ];
      for (let c = 1; c < corners.length; c++) {
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          pts.push(corners[c - 1][0] + (corners[c][0] - corners[c - 1][0]) * t, corners[c - 1][1] + (corners[c][1] - corners[c - 1][1]) * t + wobble(i) * 0.4, 0.5);
        }
      }
    } else if (style === 'underline') {
      const y = r.y + r.h + 8;
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        pts.push(r.x - 4 + (r.w + 8) * t, y + Math.sin(t * Math.PI * 3) * 2.5, 0.5);
      }
    } else {
      const y = r.y + r.h / 2;
      for (let i = 0; i <= 20; i++) pts.push(r.x - 6 + ((r.w + 12) * i) / 20, y + wobble(i) * 0.3, 0.5);
    }
    const hl = style === 'highlight';
    const styleOpts = { size: hl ? Math.max(18, r.h + 8) : 4, thinning: hl ? 0 : 0.35, simulatePressure: !hl, highlighter: hl };
    const fill = color ?? (hl ? '#facc15' : HIGHLIGHT);
    // reveal progressively
    let stroke: InkStroke | null = null;
    const total = pts.length / 3;
    const chunks = 12;
    for (let c = 1; c <= chunks; c++) {
      const upto = Math.max(2, Math.round((total * c) / chunks)) * 3;
      if (stroke) this.board.canvas.remove(stroke);
      stroke = InkStroke.fromScenePoints(pts.slice(0, upto), styleOpts, fill, { author: 'tutor' });
      this.board.canvas.add(stroke);
      this.board.canvas.requestRenderAll();
      await sleep(30);
    }
  }

  /** Text description of the board for brains. */
  summary(): BoardSummary {
    const b = this.board;
    const info = this.hooks.pageInfo();
    const selected = new Set(b.selected());
    const items = b.canvas.getObjects().map((o) => {
      const r = this.rectOf(o);
      let content: string | undefined;
      let facts: string | undefined;
      if (o instanceof MathObject) {
        content = o.latex;
        facts = equationFacts(o.latex) ?? bracketFacts(o.latex);
      }
      else if (o instanceof GraphObject) {
        content = o.fns.map((f) => f.expr).join('; ') || 'axes';
        facts = graphFacts(o);
      }
      else if (o instanceof EmbedObject) content = o.animId;
      else if ((o as any).text) content = (o as any).text;
      return {
        id: o.oid ?? '',
        kind: o.kind ?? (o.constructor as any).type,
        author: o.author,
        content,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) },
        ...(selected.has(o) ? { selected: true } : {}),
        ...(facts ? { facts } : {}),
      };
    });
    const v = b.visibleRect();
    return { page: info.index + 1, pageCount: info.count, items, view: { x: Math.round(v.x), y: Math.round(v.y), w: Math.round(v.w), h: Math.round(v.h) } };
  }
}

/** A graph's key points in words, for the tutor (exact, so it needn't work them out). */
function graphFacts(g: GraphObject): string | undefined {
  const pts = g.keyPoints();
  if (!pts.length) return undefined;
  const at = (k: string) => pts.filter((p) => p.kinds.includes(k as never)).map((p) => `(${nice(p.x)}, ${nice(p.y)})`);
  const parts: string[] = [];
  const roots = at('root');
  const turning = at('turning');
  const yInt = at('y-intercept');
  const meet = at('intersection');
  if (roots.length) parts.push(`crosses the x axis at ${roots.join(', ')}`);
  if (yInt.length) parts.push(`crosses the y axis at ${yInt.join(', ')}`);
  if (turning.length) parts.push(`turning point${turning.length > 1 ? 's' : ''} ${turning.join(', ')}`);
  if (meet.length) parts.push(`the curves meet at ${meet.join(', ')}`);
  return parts.join('; ').replace(/−/g, '-');
}

function edgePoint(r: Rect, toward: Pt, gap: number): Pt {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  const sx = dx ? (r.w / 2 + gap) / Math.abs(dx) : Infinity;
  const sy = dy ? (r.h / 2 + gap) / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}

/** Exact answers for equations with brackets, like 3(x + 2) = 2(x - 1), so the AI doesn't have to guess. */
function bracketFacts(latex: string): string | undefined {
  try {
    const plain = plainFromTex(latex);
    if (/^\s*x\s*=|=\s*x\s*$/.test(plain)) return undefined;
    return solveWithBrackets(plain)?.answer;
  } catch {
    return undefined;
  }
}
