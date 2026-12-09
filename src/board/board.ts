import {
  ActiveSelection,
  Canvas,
  Ellipse,
  FabricObject,
  Point,
  Polygon,
  Rect,
  Textbox,
  Triangle,
  util,
  type TMat2D,
} from 'fabric';
import { Emitter, clamp, uid } from '../core/events';
import { outline, outlineToPath2D, erasePoints, type InkStyle } from './ink';
import { BoardImage, EmbedObject, GraphObject, InkStroke, LineShape, MathObject, StickyNote } from './objects';
import { recogniseShape, type Recognised } from './recognize';
import { drawPaper, type Background, type Paper, inkColorFor } from './paper';

export type Tool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'text'
  | 'sticky'
  | 'laser';

export const SHAPE_TOOLS: Tool[] = ['line', 'arrow', 'rect', 'ellipse', 'triangle'];

export interface ToolStyle {
  color: string;
  penSize: number;
  highlighterColor: string;
  highlighterSize: number;
  eraserMode: 'stroke' | 'area';
  eraserSize: number;
  shapeSize: number;
  shapeFill: boolean;
  dashed: boolean;
  fontSize: number;
}

interface BoardEvents {
  change: void;
  tool: Tool;
  style: ToolStyle;
  selection: FabricObject[];
  viewport: { zoom: number };
  history: { canUndo: boolean; canRedo: boolean };
  editMath: MathObject;
  editGraph: GraphObject;
  embedDblClick: EmbedObject;
  laser: { x: number; y: number; by: 'user' | 'tutor' };
  /** The user finished a pen stroke (not the highlighter). */
  stroke: InkStroke;
}

const MAX_HISTORY = 120;
/** Undo copies are whole pages, so on a very busy page keep fewer of them (characters, about 2 bytes each). */
const MAX_HISTORY_CHARS = 30_000_000;
const MIN_HISTORY = 10;

/** Fabric canvas that paints our paper + grid as the background. */
class BoardCanvas extends Canvas {
  paper: Paper = 'light';
  background: Background = 'squares';
  _renderBackground(ctx: CanvasRenderingContext2D) {
    drawPaper(ctx, this.width, this.height, this.viewportTransform, this.paper, this.background);
  }
}

export class Board extends Emitter<BoardEvents> {
  readonly canvas: BoardCanvas;
  readonly host: HTMLElement;
  readonly overlay: HTMLCanvasElement;
  private octx: CanvasRenderingContext2D;
  tool: Tool = 'pen';
  style: ToolStyle = {
    color: '#1d2433',
    penSize: 4,
    highlighterColor: '#facc15',
    highlighterSize: 22,
    eraserMode: 'stroke',
    eraserSize: 24,
    shapeSize: 3,
    shapeFill: false,
    dashed: false,
    fontSize: 26,
  };

  // history per page
  private pageId = '';
  private stacks = new Map<string, { undo: string[]; redo: string[] }>();
  private current = '';
  private loading = false;
  private clipboard: Record<string, any>[] = [];

  // gesture state
  private spaceDown = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: null | {
    kind: 'draw' | 'pan' | 'pinch' | 'shape' | 'erase' | 'laser';
    pointerId: number;
    points?: number[];
    start?: Point;
    last?: Point;
    lastClient?: { x: number; y: number };
    pinch?: { dist: number; zoom: number; mid: { x: number; y: number }; vpt: TMat2D };
    erased?: boolean;
    style?: InkStyle;
    color?: string;
    /** Hold-to-tidy: the clean shape the stroke will become, if the pen was held still. */
    snapped?: FabricObject | null;
    holdAt?: { x: number; y: number };
  } = null;
  private holdTimer = 0;
  /** Hold the pen still at the end of a stroke to turn it into a clean shape. */
  snapShapes = true;
  private penSeenAt = 0;
  fingerDraws = true;
  private laserTrail: { x: number; y: number; t: number; by: 'user' | 'tutor' }[] = [];
  private overlayRaf = 0;
  private hover: { x: number; y: number } | null = null;

  constructor(host: HTMLElement) {
    super();
    this.host = host;
    const el = document.createElement('canvas');
    host.append(el);
    this.canvas = new BoardCanvas(el, {
      width: host.clientWidth,
      height: host.clientHeight,
      preserveObjectStacking: true,
      enableRetinaScaling: true,
      fireMiddleClick: true,
      stopContextMenu: true,
      selectionColor: 'rgba(31, 95, 87, 0.08)',
      selectionBorderColor: 'rgba(31, 95, 87, 0.7)',
      selectionLineWidth: 1.2,
      targetFindTolerance: 6,
      uniformScaling: true,
    });
    this.overlay = document.createElement('canvas');
    this.overlay.className = 'board-overlay';
    host.append(this.overlay);
    this.octx = this.overlay.getContext('2d')!;
    this.styleControls();
    this.bindCanvasEvents();
    this.bindPointer();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(host);
    this.setTool('pen');
  }

  /* ---------------- setup ---------------- */

  private styleControls() {
    FabricObject.ownDefaults.borderColor = 'rgba(31, 95, 87, 0.85)';
    FabricObject.ownDefaults.cornerColor = '#ffffff';
    FabricObject.ownDefaults.cornerStrokeColor = 'rgba(31, 95, 87, 0.95)';
    FabricObject.ownDefaults.cornerStyle = 'circle';
    FabricObject.ownDefaults.cornerSize = 11;
    FabricObject.ownDefaults.transparentCorners = false;
    FabricObject.ownDefaults.borderScaleFactor = 1.4;
    FabricObject.ownDefaults.padding = 6;
    (FabricObject.ownDefaults as any).touchCornerSize = 28;
  }

  resize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.canvas.setDimensions({ width: w, height: h });
    const dpr = window.devicePixelRatio || 1;
    this.overlay.width = Math.round(w * dpr);
    this.overlay.height = Math.round(h * dpr);
    this.overlay.style.width = w + 'px';
    this.overlay.style.height = h + 'px';
    this.canvas.requestRenderAll();
    this.drawOverlay();
  }

  setPaper(paper: Paper, background: Background) {
    const prevInk = inkColorFor(this.canvas.paper);
    const nextInk = inkColorFor(paper);
    const paperChanged = this.canvas.paper !== paper;
    this.canvas.paper = paper;
    this.canvas.background = background;
    if (paperChanged) {
      // Swap default ink so writing stays readable on the new paper.
      const swap = (c: unknown) => (typeof c === 'string' && c.toLowerCase() === prevInk ? nextInk : c);
      for (const o of this.canvas.getObjects()) this.recolor(o, swap);
      if (this.style.color.toLowerCase() === prevInk) this.setStyle({ color: nextInk });
    }
    this.canvas.requestRenderAll();
  }

  private recolor(o: FabricObject, swap: (c: unknown) => unknown) {
    if (o instanceof MathObject) {
      const c = swap(o.mathColor) as string;
      if (c !== o.mathColor) o.update(o.latex, c).then(() => this.canvas.requestRenderAll());
      return;
    }
    if (o instanceof GraphObject) {
      o.axisColor = swap(o.axisColor) as string;
      o.gridColor = this.canvas.paper === 'dark' ? 'rgba(200, 215, 235, 0.14)' : 'rgba(80, 100, 130, 0.16)';
      o.fns.forEach((f) => (f.color = swap(f.color) as string));
      o.dirty = true;
      return;
    }
    if (o instanceof StickyNote) return;
    o.set({ fill: swap(o.fill) as any, stroke: swap(o.stroke) as any });
  }

  get background(): Background {
    return this.canvas.background;
  }
  get paper(): Paper {
    return this.canvas.paper;
  }

  /* ---------------- tools & style ---------------- */

  setTool(tool: Tool) {
    this.tool = tool;
    const c = this.canvas;
    const select = tool === 'select';
    c.selection = select;
    c.skipTargetFind = !select;
    if (!select) c.discardActiveObject();
    for (const o of c.getObjects()) this.applyInteractivity(o);
    this.updateCursor();
    c.requestRenderAll();
    this.emit('tool', tool);
    this.drawOverlay();
  }

  private applyInteractivity(o: FabricObject) {
    const select = this.tool === 'select';
    const locked = !!(o as any).locked;
    o.selectable = select;
    o.evented = select;
    o.hoverCursor = select ? (locked ? 'default' : 'move') : null;
    o.lockMovementX = o.lockMovementY = o.lockRotation = o.lockScalingX = o.lockScalingY = locked;
    o.hasControls = !locked;
  }

  setStyle(patch: Partial<ToolStyle>) {
    Object.assign(this.style, patch);
    // apply colour/size to the current selection too
    const sel = this.canvas.getActiveObjects();
    if (sel.length && (patch.color || patch.penSize || patch.shapeSize || patch.dashed !== undefined)) {
      for (const o of sel) this.restyle(o, patch);
      this.canvas.requestRenderAll();
      this.commit();
    }
    this.emit('style', this.style);
    this.drawOverlay();
  }

  private restyle(o: FabricObject, patch: Partial<ToolStyle>) {
    if (patch.color) {
      if (o instanceof InkStroke && !o.highlighter) o.set('fill', patch.color);
      else if (o instanceof MathObject) o.update(o.latex, patch.color).then(() => this.canvas.requestRenderAll());
      else if (o instanceof LineShape || o instanceof Rect || o instanceof Ellipse || o instanceof Triangle) {
        o.set('stroke', patch.color);
        if (o.fill && o.fill !== 'transparent' && !(o instanceof LineShape)) o.set('fill', tint(patch.color));
      } else if (o instanceof StickyNote) {
        /* keep sticky colours */
      } else if (o instanceof Textbox) o.set('fill', patch.color);
      else if (o instanceof GraphObject && o.fns[0]) {
        o.fns[0].color = patch.color;
        o.dirty = true;
      }
    }
    if (patch.dashed !== undefined && o instanceof LineShape) o.dashed = patch.dashed;
    if (patch.shapeSize && (o instanceof LineShape || o instanceof Rect || o instanceof Ellipse || o instanceof Triangle)) {
      o.set('strokeWidth', patch.shapeSize);
    }
    if (patch.penSize && o instanceof InkStroke && !o.highlighter) {
      o.size = patch.penSize;
      o.dirty = true;
    }
  }

  private updateCursor() {
    const t = this.tool;
    let cursor = 'crosshair';
    if (t === 'select') cursor = 'default';
    else if (t === 'hand' || this.spaceDown) cursor = 'grab';
    else if (t === 'text' || t === 'sticky') cursor = 'text';
    else if (t === 'pen' || t === 'highlighter' || t === 'eraser' || t === 'laser') cursor = 'none';
    this.canvas.defaultCursor = cursor;
    this.canvas.upperCanvasEl.style.cursor = cursor;
  }

  /* ---------------- canvas events ---------------- */

  private bindCanvasEvents() {
    const c = this.canvas;
    c.on('object:added', ({ target }) => {
      if (!target.oid) target.oid = uid('o');
      this.applyInteractivity(target);
    });
    c.on('object:modified', () => this.commit());
    c.on('text:editing:exited', ({ target }) => {
      if (target instanceof Textbox && !target.text?.trim() && !(target instanceof StickyNote)) c.remove(target);
      this.commit();
    });
    const sel = () => this.emit('selection', c.getActiveObjects());
    c.on('selection:created', sel);
    c.on('selection:updated', sel);
    c.on('selection:cleared', sel);
    c.on('mouse:dblclick', ({ target }) => {
      if (target instanceof MathObject) this.emit('editMath', target);
      else if (target instanceof GraphObject) this.emit('editGraph', target);
      else if (target instanceof EmbedObject) this.emit('embedDblClick', target);
    });
  }

  /* ---------------- pointer handling ---------------- */

  private bindPointer() {
    const el = this.canvas.wrapperEl ?? this.canvas.upperCanvasEl.parentElement!;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => this.onDown(e), { capture: true });
    window.addEventListener('pointermove', (e) => this.onMove(e), { passive: true });
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e, true));
    // the side button of a stylus would otherwise open the browser's right-click menu
    el.addEventListener('contextmenu', (e) => (e as PointerEvent).pointerType === 'pen' && e.preventDefault());
    el.addEventListener('pointerleave', () => {
      this.hover = null;
      this.drawOverlay();
    });
    el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    // Safari trackpad pinch
    el.addEventListener('gesturestart', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !isTypingTarget(e.target) && !this.isEditingText()) {
        if (!this.spaceDown) {
          this.spaceDown = true;
          this.updateCursor();
        }
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.spaceDown = false;
        this.updateCursor();
      }
    });
  }

  isEditingText() {
    const a = this.canvas.getActiveObject();
    return !!(a && (a as Textbox).isEditing);
  }

  private scene(e: { clientX: number; clientY: number }) {
    const r = this.canvas.upperCanvasEl.getBoundingClientRect();
    const v = this.canvas.viewportTransform;
    return new Point((e.clientX - r.left - v[4]) / v[0], (e.clientY - r.top - v[5]) / v[3]);
  }

  private onDown(e: PointerEvent) {
    if (e.pointerType === 'pen') this.penSeenAt = Date.now();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Second finger: switch to pinch-zoom / pan, abandoning any stroke in progress.
    if (e.pointerType === 'touch' && this.pointers.size === 2) {
      this.cancelGesture();
      const [a, b] = [...this.pointers.values()];
      this.gesture = {
        kind: 'pinch',
        pointerId: e.pointerId,
        pinch: {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          zoom: this.canvas.getZoom(),
          mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          vpt: [...this.canvas.viewportTransform] as TMat2D,
        },
      };
      this.canvas.discardActiveObject();
      e.stopPropagation();
      return;
    }
    if (this.gesture) return;

    // A stylus's eraser end (buttons 32) or side button (buttons 2) rubs out, whatever tool is picked.
    if (e.pointerType === 'pen' && e.buttons & 34 && this.tool !== 'hand') {
      e.stopPropagation();
      e.preventDefault();
      const p = this.scene(e);
      this.gesture = { kind: 'erase', pointerId: e.pointerId, last: p };
      this.eraseAt(p, p);
      this.drawOverlay();
      return;
    }

    const touchPans =
      e.pointerType === 'touch' && (!this.fingerDraws || Date.now() - this.penSeenAt < 1000 * 60 * 10) && this.tool !== 'select';
    const wantsPan = this.tool === 'hand' || this.spaceDown || e.button === 1 || touchPans;
    if (wantsPan) {
      this.gesture = { kind: 'pan', pointerId: e.pointerId, lastClient: { x: e.clientX, y: e.clientY } };
      this.canvas.upperCanvasEl.style.cursor = 'grabbing';
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (this.tool === 'select') return; // fabric handles selection
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.stopPropagation();
    e.preventDefault();
    const p = this.scene(e);
    const t = this.tool;
    if (t === 'pen' || t === 'highlighter') {
      const hl = t === 'highlighter';
      const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
      this.gesture = {
        kind: 'draw',
        pointerId: e.pointerId,
        points: [p.x, p.y, pressure],
        style: {
          size: hl ? this.style.highlighterSize : this.style.penSize,
          thinning: hl ? 0 : e.pointerType === 'pen' ? 0.6 : 0.5,
          simulatePressure: e.pointerType !== 'pen',
          highlighter: hl,
        },
        color: hl ? this.style.highlighterColor : this.style.color,
      };
      if (!hl && this.snapShapes) this.armHold(e);
    } else if (t === 'eraser') {
      this.gesture = { kind: 'erase', pointerId: e.pointerId, last: p };
      this.eraseAt(p, p);
    } else if (t === 'laser') {
      this.gesture = { kind: 'laser', pointerId: e.pointerId };
      this.pushLaser(p.x, p.y, 'user');
    } else if (SHAPE_TOOLS.includes(t)) {
      this.gesture = { kind: 'shape', pointerId: e.pointerId, start: p, last: p };
    } else if (t === 'text') {
      this.addText('', p.x, p.y, true);
    } else if (t === 'sticky') {
      this.addSticky('', p.x, p.y, true);
    }
    this.drawOverlay();
  }

  private onMove(e: PointerEvent) {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.gesture;
    const overBoard = e.target instanceof Node && this.host.contains(e.target as Node);
    if (!g) {
      if (overBoard && e.pointerType !== 'touch') {
        const p = this.scene(e);
        this.hover = { x: p.x, y: p.y };
        if (this.tool === 'laser') this.pushLaser(p.x, p.y, 'user');
        this.drawOverlay();
      }
      return;
    }
    if (g.kind === 'pinch') {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const pin = g.pinch!;
      const zoom = clamp((pin.zoom * dist) / pin.dist, 0.1, 8);
      const r = this.canvas.upperCanvasEl.getBoundingClientRect();
      // keep the scene point under the original midpoint under the new midpoint
      const sx = (pin.mid.x - r.left - pin.vpt[4]) / pin.vpt[0];
      const sy = (pin.mid.y - r.top - pin.vpt[5]) / pin.vpt[3];
      this.canvas.setViewportTransform([zoom, 0, 0, zoom, mid.x - r.left - sx * zoom, mid.y - r.top - sy * zoom]);
      this.emit('viewport', { zoom });
      this.drawOverlay();
      return;
    }
    if (e.pointerId !== g.pointerId) return;
    if (g.kind === 'pan') {
      const dx = e.clientX - g.lastClient!.x;
      const dy = e.clientY - g.lastClient!.y;
      g.lastClient = { x: e.clientX, y: e.clientY };
      this.canvas.relativePan(new Point(dx, dy));
      this.emit('viewport', { zoom: this.canvas.getZoom() });
      this.drawOverlay();
      return;
    }
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const list = events.length ? events : [e];
    if (g.kind === 'draw') {
      if (g.holdAt) {
        const moved = Math.hypot(e.clientX - g.holdAt.x, e.clientY - g.holdAt.y);
        if (g.snapped) {
          // moving on after a snap goes back to freehand
          if (moved > 12) g.snapped = null;
          else return;
        }
        if (moved > 3) this.armHold(e);
      }
      for (const ev of list) {
        const p = this.scene(ev);
        const pressure = ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5;
        const pts = g.points!;
        const lx = pts[pts.length - 3];
        const ly = pts[pts.length - 2];
        if (Math.hypot(p.x - lx, p.y - ly) * this.canvas.getZoom() < 0.6) continue;
        pts.push(p.x, p.y, pressure);
      }
      this.hover = { x: pts_last(g.points!)[0], y: pts_last(g.points!)[1] };
    } else if (g.kind === 'erase') {
      for (const ev of list) {
        const p = this.scene(ev);
        this.eraseAt(g.last!, p);
        g.last = p;
      }
      this.hover = { x: g.last!.x, y: g.last!.y };
    } else if (g.kind === 'laser') {
      const p = this.scene(e);
      this.pushLaser(p.x, p.y, 'user');
      this.hover = { x: p.x, y: p.y };
    } else if (g.kind === 'shape') {
      g.last = this.scene(e);
      (g as any).shift = e.shiftKey;
    }
    this.drawOverlay();
  }

  private onUp(e: PointerEvent, cancelled = false) {
    this.pointers.delete(e.pointerId);
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (this.pointers.size === 0) this.gesture = null;
      return;
    }
    if (e.pointerId !== g.pointerId) return;
    this.gesture = null;
    if (cancelled) {
      this.drawOverlay();
      return;
    }
    if (g.kind === 'pan') this.updateCursor();
    clearTimeout(this.holdTimer);
    if (g.kind === 'draw' && g.snapped) {
      g.snapped.author = 'user';
      this.canvas.add(g.snapped);
      this.commit();
    } else if (g.kind === 'draw' && g.points!.length >= 3) {
      const stroke = InkStroke.fromScenePoints(g.points!, g.style!, g.color!, { author: 'user' });
      this.canvas.add(stroke);
      this.commit();
      if (!stroke.highlighter) this.emit('stroke', stroke);
    } else if (g.kind === 'erase' && g.erased) {
      this.commit();
    } else if (g.kind === 'shape') {
      this.finishShape(g.start!, g.last!, (g as any).shift);
    }
    this.drawOverlay();
  }

  private cancelGesture() {
    this.gesture = null;
    this.drawOverlay();
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    const c = this.canvas;
    if (e.ctrlKey || e.metaKey) {
      // pinch on trackpads also arrives as ctrl+wheel
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025));
      const zoom = clamp(c.getZoom() * factor, 0.1, 8);
      const r = c.upperCanvasEl.getBoundingClientRect();
      c.zoomToPoint(new Point(e.clientX - r.left, e.clientY - r.top), zoom);
    } else {
      const k = e.deltaMode === 1 ? 20 : 1;
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      c.relativePan(new Point(-dx * k, -dy * k));
    }
    this.emit('viewport', { zoom: c.getZoom() });
    this.drawOverlay();
  }

  /* ---------------- erasing ---------------- */

  private eraseAt(from: Point, to: Point) {
    const r = this.style.eraserSize / 2 / this.canvas.getZoom();
    const steps = Math.max(1, Math.ceil(from.distanceFrom(to) / (r * 0.5)));
    const g = this.gesture;
    for (let s = 1; s <= steps; s++) {
      const x = from.x + ((to.x - from.x) * s) / steps;
      const y = from.y + ((to.y - from.y) * s) / steps;
      for (const o of [...this.canvas.getObjects()].reverse()) {
        if (this.eraseObject(o, x, y, r)) {
          if (g) g.erased = true;
        }
      }
    }
  }

  private eraseObject(o: FabricObject, x: number, y: number, r: number): boolean {
    if ((o as any).locked) return false;
    if (o instanceof InkStroke) {
      if (!o.hitsCircle(x, y, r)) return false;
      if (this.style.eraserMode === 'stroke') {
        this.canvas.remove(o);
        return true;
      }
      // area erase: cut the stroke, keep the remaining pieces
      const local = o.toLocal(x, y);
      const scale = o.avgScale;
      const pieces = erasePoints(o.points, local.x, local.y, r / scale + o.size / 2, Math.max(1, o.size / 3));
      const idx = this.canvas.getObjects().indexOf(o);
      this.canvas.remove(o);
      pieces.forEach((pc, i) => {
        const scenePts: number[] = [];
        for (let k = 0; k < pc.length; k += 3) {
          const s = o.localToScene(pc[k], pc[k + 1]);
          scenePts.push(s.x, s.y, pc[k + 2]);
        }
        const style = { ...o.style, size: o.size * scale };
        const piece = InkStroke.fromScenePoints(scenePts, style, o.fill as string, { author: o.author, opacity: o.opacity });
        this.canvas.insertAt(idx + i, piece);
      });
      return true;
    }
    if (this.style.eraserMode === 'stroke') {
      if (o.containsPoint(new Point(x, y))) {
        this.canvas.remove(o);
        return true;
      }
    }
    return false;
  }

  /* ---------------- shapes ---------------- */

  private shapeGeometry(a: Point, b: Point, shift: boolean) {
    let bx = b.x;
    let by = b.y;
    const t = this.tool;
    if (shift) {
      if (t === 'line' || t === 'arrow') {
        const ang = Math.round(Math.atan2(by - a.y, bx - a.x) / (Math.PI / 12)) * (Math.PI / 12);
        const len = Math.hypot(bx - a.x, by - a.y);
        bx = a.x + Math.cos(ang) * len;
        by = a.y + Math.sin(ang) * len;
      } else {
        const s = Math.max(Math.abs(bx - a.x), Math.abs(by - a.y));
        bx = a.x + Math.sign(bx - a.x || 1) * s;
        by = a.y + Math.sign(by - a.y || 1) * s;
      }
    }
    return { ax: a.x, ay: a.y, bx, by };
  }

  private finishShape(a: Point, b: Point, shift: boolean) {
    const { ax, ay, bx, by } = this.shapeGeometry(a, b, shift);
    if (Math.hypot(bx - ax, by - ay) * this.canvas.getZoom() < 4) return;
    const obj = this.makeShape(this.tool, ax, ay, bx, by);
    if (!obj) return;
    obj.author = 'user';
    this.canvas.add(obj);
    this.commit();
  }

  private previewObject(ctx: CanvasRenderingContext2D, obj: FabricObject) {
    ctx.save();
    const m = obj.calcTransformMatrix();
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    obj._render(ctx);
    if ((obj as any).stroke && !(obj instanceof LineShape)) {
      ctx.lineWidth = obj.strokeWidth;
      ctx.strokeStyle = obj.stroke as string;
      ctx.lineJoin = 'round';
      if (obj.strokeDashArray) ctx.setLineDash(obj.strokeDashArray);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Pen held still: after a moment, see if the stroke is a shape and snap it. */
  private armHold(e: PointerEvent) {
    const g = this.gesture;
    if (!g) return;
    g.holdAt = { x: e.clientX, y: e.clientY };
    clearTimeout(this.holdTimer);
    this.holdTimer = window.setTimeout(() => {
      if (this.gesture !== g || g.kind !== 'draw' || !g.points) return;
      const rec = recogniseShape(g.points, 56 / this.canvas.getZoom());
      if (!rec) return;
      g.snapped = this.shapeFrom(rec, g.color!, Math.max(2, g.style!.size * 0.75));
      navigator.vibrate?.(8);
      this.drawOverlay();
    }, 650);
  }

  shapeFrom(rec: Recognised, color: string, width: number): FabricObject {
    const opts = { color, width, fill: false, dashed: false };
    if (rec.kind === 'line') return this.makeShape('line', rec.a.x, rec.a.y, rec.b.x, rec.b.y, opts)!;
    if (rec.kind === 'ellipse') return this.makeShape('ellipse', rec.cx - rec.rx, rec.cy - rec.ry, rec.cx + rec.rx, rec.cy + rec.ry, opts)!;
    if (rec.kind === 'rect') return this.makeShape('rect', rec.x, rec.y, rec.x + rec.w, rec.y + rec.h, opts)!;
    return new Polygon(rec.points, {
      stroke: color,
      strokeWidth: width,
      strokeUniform: true,
      strokeLineJoin: 'round',
      fill: 'transparent',
      kind: 'shape',
    } as any);
  }

  makeShape(
    kind: Tool | string,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    opts: { color?: string; width?: number; fill?: boolean; dashed?: boolean } = {},
  ): FabricObject | null {
    const color = opts.color ?? this.style.color;
    const sw = opts.width ?? this.style.shapeSize;
    const fill = opts.fill ?? this.style.shapeFill;
    const dashed = opts.dashed ?? this.style.dashed;
    const left = (ax + bx) / 2;
    const top = (ay + by) / 2;
    const w = Math.abs(bx - ax);
    const h = Math.abs(by - ay);
    const common = {
      left,
      top,
      stroke: color,
      strokeWidth: sw,
      strokeUniform: true,
      fill: fill ? tint(color) : 'transparent',
      strokeDashArray: dashed ? [sw * 3, sw * 2.5] : null,
      strokeLineJoin: 'round' as const,
      kind: 'shape',
    };
    switch (kind) {
      case 'line':
      case 'arrow':
        return LineShape.between(ax, ay, bx, by, {
          stroke: color,
          strokeWidth: sw,
          arrowEnd: kind === 'arrow',
          dashed,
          kind: 'shape',
        });
      case 'rect':
        return new Rect({ ...common, width: w, height: h, rx: 3, ry: 3 });
      case 'ellipse':
        return new Ellipse({ ...common, rx: w / 2, ry: h / 2 });
      case 'triangle':
        return new Triangle({ ...common, width: w, height: h });
    }
    return null;
  }

  /* ---------------- overlay (live ink, previews, cursors, laser) ---------------- */

  private pushLaser(x: number, y: number, by: 'user' | 'tutor') {
    this.laserTrail.push({ x, y, t: performance.now(), by });
    this.emit('laser', { x, y, by });
    this.scheduleOverlay();
  }

  /** Tutor-driven laser pointer: glide to a point. */
  pointAt(x: number, y: number) {
    const last = [...this.laserTrail].reverse().find((p) => p.by === 'tutor');
    const from = last && performance.now() - last.t < 1500 ? last : { x: x - 40, y: y - 40 };
    const steps = 18;
    for (let i = 1; i <= steps; i++) {
      setTimeout(() => {
        const t = easeInOut(i / steps);
        this.pushLaser(from.x + (x - from.x) * t, from.y + (y - from.y) * t, 'tutor');
      }, i * 22);
    }
  }

  private scheduleOverlay() {
    if (this.overlayRaf) return;
    this.overlayRaf = requestAnimationFrame(() => {
      this.overlayRaf = 0;
      this.drawOverlay();
      const now = performance.now();
      this.laserTrail = this.laserTrail.filter((p) => now - p.t < 900);
      if (this.laserTrail.length) this.scheduleOverlay();
    });
  }

  drawOverlay() {
    const ctx = this.octx;
    const dpr = window.devicePixelRatio || 1;
    const v = this.canvas.viewportTransform;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    ctx.setTransform(dpr * v[0], 0, 0, dpr * v[3], dpr * v[4], dpr * v[5]);
    const zoom = v[0];
    const g = this.gesture;

    if (g?.kind === 'draw' && g.snapped) {
      this.previewObject(ctx, g.snapped);
    } else if (g?.kind === 'draw' && g.points) {
      ctx.save();
      ctx.globalAlpha = g.style!.highlighter ? 0.38 : 1;
      ctx.fillStyle = g.color!;
      ctx.fill(outlineToPath2D(outline(g.points, g.style!, false)));
      ctx.restore();
    }
    if (g?.kind === 'shape' && g.start && g.last) {
      const { ax, ay, bx, by } = this.shapeGeometry(g.start, g.last, (g as any).shift);
      const obj = this.makeShape(this.tool, ax, ay, bx, by);
      if (obj) this.previewObject(ctx, obj);
    }

    // laser trail
    if (this.laserTrail.length > 1) {
      const now = performance.now();
      for (const by of ['user', 'tutor'] as const) {
        const pts = this.laserTrail.filter((p) => p.by === by);
        const color = by === 'user' ? '239, 68, 68' : '240, 180, 76';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < pts.length; i++) {
          const age = (now - pts[i].t) / 900;
          if (age >= 1) continue;
          ctx.strokeStyle = `rgba(${color}, ${0.85 * (1 - age)})`;
          ctx.lineWidth = (6 * (1 - age * 0.6)) / zoom;
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
        }
        const head = pts[pts.length - 1];
        if (head && now - head.t < 900) {
          ctx.fillStyle = `rgba(${color}, 0.95)`;
          ctx.shadowColor = `rgba(${color}, 0.8)`;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 5 / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    }

    // coordinates when pointing at a curve (select and hand tools)
    if (this.hover && !g && (this.tool === 'select' || this.tool === 'hand')) this.drawTrace(ctx, this.hover, zoom);

    // tool cursors
    const hv = this.hover;
    if (hv && !this.spaceDown && this.tool !== 'select' && this.tool !== 'hand') {
      ctx.lineWidth = 1.2 / zoom;
      if (this.tool === 'pen' || this.tool === 'highlighter') {
        const hl = this.tool === 'highlighter';
        const size = hl ? this.style.highlighterSize : this.style.penSize;
        ctx.fillStyle = hl ? this.style.highlighterColor : this.style.color;
        ctx.globalAlpha = hl ? 0.5 : 0.9;
        ctx.beginPath();
        ctx.arc(hv.x, hv.y, Math.max(size / 2, 1.5 / zoom), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (this.tool === 'eraser') {
        const r = this.style.eraserSize / 2 / zoom;
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.strokeStyle = this.paper === 'dark' ? 'rgba(255,255,255,0.7)' : 'rgba(30,40,55,0.6)';
        ctx.beginPath();
        ctx.arc(hv.x, hv.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (this.tool === 'laser' && !this.laserTrail.length) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
        ctx.beginPath();
        ctx.arc(hv.x, hv.y, 5 / zoom, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawTrace(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, zoom: number) {
    const objs = this.canvas.getObjects();
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (!(o instanceof GraphObject) || !o.visible) continue;
      const m = o.calcTransformMatrix();
      const local = util.transformPoint(new Point(at.x, at.y), util.invertTransform(m));
      const scale = Math.abs(o.scaleY || 1) * zoom;
      const hit = o.traceAt(local.x, local.y, 14 / scale);
      if (!hit) {
        if (Math.abs(local.x) <= o.width / 2 && Math.abs(local.y) <= o.height / 2) return; // over a graph, not near a curve
        continue;
      }
      const p = util.transformPoint(new Point(hit.lx, hit.ly), m);
      const r = 5 / zoom;
      ctx.save();
      ctx.fillStyle = hit.color;
      ctx.strokeStyle = this.paper === 'dark' ? '#111' : '#fff';
      ctx.lineWidth = 2 / zoom;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const nice = (v: number) => {
        const s = (Math.round(v * 100) / 100).toString();
        return s === '-0' ? '0' : s.replace('-', '−');
      };
      const text = `(${nice(hit.x)}, ${nice(hit.y)})`;
      const fs = 13 / zoom;
      ctx.font = `600 ${fs}px Inter Variable, Inter, system-ui, sans-serif`;
      const tw = ctx.measureText(text).width;
      const pad = 6 / zoom;
      const bx = p.x + 10 / zoom;
      const by = p.y - 10 / zoom - fs - pad * 2;
      ctx.fillStyle = this.paper === 'dark' ? 'rgba(20,24,32,0.92)' : 'rgba(255,255,255,0.95)';
      ctx.strokeStyle = hit.color;
      ctx.lineWidth = 1.2 / zoom;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw + pad * 2, fs + pad * 2, 6 / zoom);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = this.paper === 'dark' ? '#eef1f5' : '#1d2433';
      ctx.textBaseline = 'top';
      ctx.fillText(text, bx + pad, by + pad);
      ctx.restore();
      return;
    }
  }

  /* ---------------- adding content (used by UI and tutor) ---------------- */

  /** Centre of what the user is currently looking at, in board units. */
  viewCenter(): Point {
    const v = this.canvas.viewportTransform;
    return new Point((this.canvas.width / 2 - v[4]) / v[0], (this.canvas.height / 2 - v[5]) / v[3]);
  }

  /**
   * Move a new object (centred at its left/top) down until it doesn't cover anything already on
   * the page, so things added one after another don't pile up.
   */
  findFreeSpot(obj: FabricObject) {
    const w = obj.getScaledWidth();
    const h = obj.getScaledHeight();
    const c = obj.getCenterPoint();
    let x = c.x - w / 2;
    let y = c.y - h / 2;
    const others = this.canvas.getObjects().filter((o) => o !== obj && o.visible !== false);
    for (let i = 0; i < 30; i++) {
      const hit = others.find((o) => {
        const r = o.getBoundingRect();
        return x < r.left + r.width && x + w > r.left && y < r.top + r.height && y + h > r.top;
      });
      if (!hit) break;
      const r = hit.getBoundingRect();
      y = r.top + r.height + 20;
    }
    obj.setPositionByOrigin(new Point(x + w / 2, y + h / 2), 'center', 'center');
    obj.setCoords();
    this.ensureVisible({ x, y, w, h });
  }

  visibleRect() {
    const v = this.canvas.viewportTransform;
    return {
      x: -v[4] / v[0],
      y: -v[5] / v[3],
      w: this.canvas.width / v[0],
      h: this.canvas.height / v[3],
    };
  }

  add(obj: FabricObject, opts: { select?: boolean; commit?: boolean; author?: 'user' | 'tutor' } = {}) {
    obj.author ??= opts.author ?? 'user';
    this.canvas.add(obj);
    if (opts.select) {
      if (this.tool !== 'select') this.setTool('select');
      this.canvas.setActiveObject(obj);
    }
    this.canvas.requestRenderAll();
    if (opts.commit !== false) this.commit();
    return obj;
  }

  addText(text: string, x: number, y: number, edit = false, opts: Record<string, any> = {}) {
    const tb = new Textbox(text, {
      left: x,
      top: y,
      originX: 'left',
      originY: 'top',
      width: opts.width ?? 320,
      fontSize: opts.fontSize ?? this.style.fontSize,
      fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
      fill: opts.color ?? this.style.color,
      lineHeight: 1.3,
      kind: 'text',
      author: 'user',
      ...opts,
    } as any);
    this.canvas.add(tb);
    if (edit) {
      if (this.tool !== 'select') this.setTool('select');
      this.canvas.setActiveObject(tb);
      tb.enterEditing();
      tb.selectAll();
    } else this.commit();
    return tb;
  }

  addSticky(text: string, x: number, y: number, edit = false, color = '#fde68a', author: 'user' | 'tutor' = 'user') {
    const note = new StickyNote(text || '', { noteColor: color, author });
    note.setPositionByOrigin(new Point(x + 16, y + 16), 'left', 'top');
    this.canvas.add(note);
    if (edit) {
      if (this.tool !== 'select') this.setTool('select');
      this.canvas.setActiveObject(note);
      note.enterEditing();
    } else this.commit();
    return note;
  }

  async addImage(src: string, assetId: string | undefined, opts: { maxW?: number; at?: Point; extra?: Record<string, any>; select?: boolean } = {}) {
    const img = await BoardImage.fromURL(src);
    const b = img as BoardImage;
    b.assetId = assetId;
    Object.assign(b, opts.extra ?? {});
    const view = this.visibleRect();
    const maxW = opts.maxW ?? Math.min(view.w * 0.7, 900);
    const scale = Math.min(1, maxW / (img.width || 1), (view.h * 0.8) / (img.height || 1));
    const c = opts.at ?? this.viewCenter();
    b.set({ left: c.x, top: c.y, scaleX: scale, scaleY: scale, kind: 'image' });
    this.add(b, { select: opts.select ?? true });
    return b;
  }

  /* ---------------- selection operations ---------------- */

  selected() {
    return this.canvas.getActiveObjects();
  }

  deleteSelection() {
    const sel = this.canvas.getActiveObjects();
    if (!sel.length) return;
    this.canvas.discardActiveObject();
    for (const o of sel) this.canvas.remove(o);
    this.canvas.requestRenderAll();
    this.commit();
  }

  async copy() {
    const sel = this.canvas.getActiveObjects();
    if (!sel.length) return false;
    const active = this.canvas.getActiveObject();
    // objects inside an ActiveSelection have group-relative coords; serialise in scene space
    this.clipboard = sel.map((o) => {
      const json = o.toObject();
      if (active instanceof ActiveSelection) {
        const m = util.multiplyTransformMatrices(active.calcTransformMatrix(), o.calcOwnMatrix());
        const d = util.qrDecompose(m);
        Object.assign(json, {
          left: d.translateX,
          top: d.translateY,
          angle: d.angle,
          scaleX: d.scaleX,
          scaleY: d.scaleY,
          originX: 'center',
          originY: 'center',
        });
        if (o.originX !== 'center' || o.originY !== 'center') {
          json.originX = 'center';
          json.originY = 'center';
        }
      }
      return json;
    });
    return true;
  }

  async paste(offset = 24) {
    if (!this.clipboard.length) return;
    const objs = (await util.enlivenObjects(this.clipboard)) as FabricObject[];
    this.canvas.discardActiveObject();
    if (this.tool !== 'select') this.setTool('select');
    for (const o of objs) {
      o.set({ left: (o.left ?? 0) + offset, top: (o.top ?? 0) + offset });
      o.oid = uid('o');
      this.canvas.add(o);
    }
    // next paste goes further
    this.clipboard = this.clipboard.map((j) => ({ ...j, left: j.left + offset, top: j.top + offset }));
    if (objs.length === 1) this.canvas.setActiveObject(objs[0]);
    else this.canvas.setActiveObject(new ActiveSelection(objs, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
    this.commit();
  }

  async duplicate() {
    if (await this.copy()) await this.paste();
  }

  selectAll() {
    if (this.tool !== 'select') this.setTool('select');
    const objs = this.canvas.getObjects().filter((o) => o.selectable);
    if (!objs.length) return;
    this.canvas.discardActiveObject();
    this.canvas.setActiveObject(objs.length === 1 ? objs[0] : new ActiveSelection(objs, { canvas: this.canvas }));
    this.canvas.requestRenderAll();
  }

  bringForward(toFront = false) {
    for (const o of this.canvas.getActiveObjects()) toFront ? this.canvas.bringObjectToFront(o) : this.canvas.bringObjectForward(o);
    this.commit();
  }
  sendBackward(toBack = false) {
    for (const o of this.canvas.getActiveObjects()) toBack ? this.canvas.sendObjectToBack(o) : this.canvas.sendObjectBackwards(o);
    this.commit();
  }

  nudge(dx: number, dy: number) {
    const a = this.canvas.getActiveObject();
    if (!a) return;
    a.set({ left: (a.left ?? 0) + dx, top: (a.top ?? 0) + dy });
    a.setCoords();
    this.canvas.requestRenderAll();
    this.commit();
  }

  /* ---------------- view ---------------- */

  zoomBy(factor: number) {
    const c = this.canvas;
    const zoom = clamp(c.getZoom() * factor, 0.1, 8);
    c.zoomToPoint(new Point(c.width / 2, c.height / 2), zoom);
    this.emit('viewport', { zoom });
    this.drawOverlay();
  }

  setZoom(zoom: number) {
    this.zoomBy(zoom / this.canvas.getZoom());
  }

  contentBounds(): { x: number; y: number; w: number; h: number } | null {
    const objs = this.canvas.getObjects();
    if (!objs.length) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const o of objs) {
      const r = o.getBoundingRect();
      // getBoundingRect is in scene coords in fabric v6+
      minX = Math.min(minX, r.left);
      minY = Math.min(minY, r.top);
      maxX = Math.max(maxX, r.left + r.width);
      maxY = Math.max(maxY, r.top + r.height);
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  fitToContent(animate = true) {
    const b = this.contentBounds();
    if (!b) return this.resetView(animate);
    this.showRect(b, animate, 1.5);
  }

  resetView(animate = true) {
    this.animateTo([1, 0, 0, 1, 0, 0], animate);
  }

  /** Screen space taken by floating UI (tool rail, tiles, page strip), so fitting avoids it. */
  insets = { left: 76, right: 16, top: 64, bottom: 76 };

  /** Move the view so that rect is visible. */
  showRect(b: { x: number; y: number; w: number; h: number }, animate = true, maxZoom = 1.5, pad = 40) {
    const c = this.canvas;
    const ins = this.insets;
    const availW = Math.max(120, c.width - ins.left - ins.right - pad * 2);
    const availH = Math.max(120, c.height - ins.top - ins.bottom - pad * 2);
    const zoom = clamp(Math.min(availW / Math.max(b.w, 1), availH / Math.max(b.h, 1)), 0.1, maxZoom);
    const cx = ins.left + pad + availW / 2;
    const cy = ins.top + pad + availH / 2;
    const tx = cx - (b.x + b.w / 2) * zoom;
    const ty = cy - (b.y + b.h / 2) * zoom;
    this.animateTo([zoom, 0, 0, zoom, tx, ty], animate);
  }

  /** Pan (without zooming) just enough to make rect visible. */
  /** Measured screen pixels hidden by floating toolbars right now (the room fills this in). */
  liveInsets: () => { left: number; top: number; right: number; bottom: number } = () => this.insets;

  ensureVisible(b: { x: number; y: number; w: number; h: number }, animate = true) {
    const v = this.visibleRect();
    const zoom = this.canvas.getZoom();
    const ins = this.liveInsets();
    const left = Math.max(40, Math.min(ins.left, this.canvas.width * 0.35)) / zoom;
    const right = 40 / zoom;
    const top = Math.max(40, Math.min(ins.top, this.canvas.height * 0.25)) / zoom;
    // captions and the page strip sit over the bottom of the board
    const bottom = Math.max(40, Math.min(ins.bottom, this.canvas.height * 0.25)) / zoom;
    let dx = 0;
    let dy = 0;
    if (b.x < v.x + left) dx = b.x - left - v.x;
    else if (b.x + b.w > v.x + v.w - right) dx = Math.min(b.x + b.w + right - (v.x + v.w), b.x - left - v.x);
    if (b.y < v.y + top) dy = b.y - top - v.y;
    else if (b.y + b.h > v.y + v.h - bottom) dy = Math.min(b.y + b.h + bottom - (v.y + v.h), b.y - top - v.y);
    if (!dx && !dy) return;
    const vpt = [...this.canvas.viewportTransform] as TMat2D;
    const z = vpt[0];
    vpt[4] -= dx * z;
    vpt[5] -= dy * z;
    this.animateTo(vpt, animate);
  }

  private viewAnim = 0;
  animateTo(target: TMat2D, animate = true) {
    cancelAnimationFrame(this.viewAnim);
    const c = this.canvas;
    const from = [...c.viewportTransform];
    if (!animate) {
      c.setViewportTransform(target);
      this.emit('viewport', { zoom: target[0] });
      this.drawOverlay();
      return;
    }
    const start = performance.now();
    const dur = 420;
    const step = (now: number) => {
      const t = easeInOut(Math.min(1, (now - start) / dur));
      // interpolate zoom geometrically for a natural feel
      const z = from[0] * Math.pow(target[0] / from[0], t);
      // interpolate the scene point at the view centre
      const cx0 = (c.width / 2 - from[4]) / from[0];
      const cy0 = (c.height / 2 - from[5]) / from[3];
      const cx1 = (c.width / 2 - target[4]) / target[0];
      const cy1 = (c.height / 2 - target[5]) / target[3];
      const cx = cx0 + (cx1 - cx0) * t;
      const cy = cy0 + (cy1 - cy0) * t;
      c.setViewportTransform([z, 0, 0, z, c.width / 2 - cx * z, c.height / 2 - cy * z]);
      this.emit('viewport', { zoom: z });
      this.drawOverlay();
      if (t < 1) this.viewAnim = requestAnimationFrame(step);
    };
    this.viewAnim = requestAnimationFrame(step);
  }

  /* ---------------- history & pages ---------------- */

  serialize(): string {
    return JSON.stringify({ objects: this.canvas.getObjects().map((o) => o.toObject()) });
  }

  /** Switch to a page's content. History is kept per page for the session. */
  async loadPage(pageId: string, json: string) {
    this.pageId = pageId;
    if (!this.stacks.has(pageId)) this.stacks.set(pageId, { undo: [], redo: [] });
    await this.loadJSON(json);
    this.current = this.serialize();
    this.emitHistory();
  }

  private async loadJSON(json: string) {
    this.loading = true;
    try {
      this.canvas.discardActiveObject();
      await this.canvas.loadFromJSON(json || '{"objects":[]}');
      for (const o of this.canvas.getObjects()) this.applyInteractivity(o);
    } finally {
      this.loading = false;
    }
    this.canvas.requestRenderAll();
  }

  commit() {
    if (this.loading) return;
    const snap = this.serialize();
    if (snap === this.current) return;
    const st = this.stacks.get(this.pageId) ?? { undo: [], redo: [] };
    this.stacks.set(this.pageId, st);
    st.undo.push(this.current);
    if (st.undo.length > MAX_HISTORY) st.undo.shift();
    let chars = st.undo.reduce((n, x) => n + (x?.length ?? 0), 0);
    while (chars > MAX_HISTORY_CHARS && st.undo.length > MIN_HISTORY) chars -= st.undo.shift()?.length ?? 0;
    st.redo = [];
    this.current = snap;
    this.emitHistory();
    this.emit('change');
  }

  async undo() {
    const st = this.stacks.get(this.pageId);
    if (!st?.undo.length || this.isEditingText()) return;
    st.redo.push(this.current);
    this.current = st.undo.pop()!;
    await this.loadJSON(this.current);
    this.emitHistory();
    this.emit('change');
  }

  async redo() {
    const st = this.stacks.get(this.pageId);
    if (!st?.redo.length) return;
    st.undo.push(this.current);
    this.current = st.redo.pop()!;
    await this.loadJSON(this.current);
    this.emitHistory();
    this.emit('change');
  }

  private emitHistory() {
    const st = this.stacks.get(this.pageId);
    this.emit('history', { canUndo: !!st?.undo.length, canRedo: !!st?.redo.length });
  }

  clear() {
    this.canvas.discardActiveObject();
    this.canvas.remove(...this.canvas.getObjects());
    this.commit();
  }

  /* ---------------- export ---------------- */

  /** Render a region (scene coords) to a canvas, including the paper. */
  renderRegion(b: { x: number; y: number; w: number; h: number }, scale = 2): HTMLCanvasElement {
    const c = this.canvas;
    const vpt = [...c.viewportTransform] as TMat2D;
    c.viewportTransform = [1, 0, 0, 1, 0, 0];
    const el = c.toCanvasElement(scale, { left: b.x, top: b.y, width: b.w, height: b.h } as any);
    c.viewportTransform = vpt;
    c.calcViewportBoundaries();
    c.requestRenderAll();
    return el;
  }

  /** PNG of all content on this page (or the visible area if empty). */
  snapshot(scale = 2, pad = 40): HTMLCanvasElement {
    const b = this.contentBounds() ?? this.visibleRect();
    return this.renderRegion({ x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 }, scale);
  }
}

function pts_last(p: number[]) {
  return [p[p.length - 3], p[p.length - 2]];
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function tint(color: string) {
  // translucent fill of the stroke colour
  if (color.startsWith('#') && color.length === 7) return color + '22';
  return 'rgba(31, 95, 87, 0.12)';
}

function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}
