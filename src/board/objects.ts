import { keyPoints, nice, type KeyPoint } from '../math/keypoints';
import { FabricImage, FabricObject, Textbox, classRegistry, type TOptions } from 'fabric';
import { bounds, distToSegmentSq, outline, outlineToPath2D, type InkStyle } from './ink';
import { parseGraph, type ParsedGraph } from '../math/expr';
import { svgToDataUrl, texToSvg } from '../math/tex';
import { texToPlain } from '../math/plain';

/** Properties every board object carries in saved JSON. */
const BASE_PROPS = ['oid', 'kind', 'author', 'locked'];
FabricObject.customProperties = BASE_PROPS;

const MATH_RENDER_SCALE = 3;

/* ------------------------------------------------------------------ */
/* Ink stroke: pressure-sensitive pen / highlighter stroke             */
/* ------------------------------------------------------------------ */

export class InkStroke extends FabricObject {
  static type = 'InkStroke';
  static customProperties = [...BASE_PROPS, 'points', 'size', 'thinning', 'simulatePressure', 'highlighter'];
  declare points: number[];
  declare size: number;
  declare thinning: number;
  declare simulatePressure: boolean;
  declare highlighter: boolean;
  private _p2d?: Path2D;
  private _p2dKey?: string;

  constructor(options: Record<string, any> = {}) {
    super({ strokeWidth: 0, objectCaching: true, perPixelTargetFind: true, ...options } as any);
    this.points ??= [];
    this.size ??= 4;
    this.thinning ??= 0.55;
    this.simulatePressure ??= true;
    this.highlighter ??= false;
    this.kind ??= this.highlighter ? 'highlight' : 'ink';
  }

  /** Build a stroke from scene-space points; centres the object on them. */
  static fromScenePoints(scenePts: number[], style: InkStyle, fill: string, extra: Record<string, any> = {}) {
    const b = bounds(scenePts);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const local: number[] = [];
    for (let i = 0; i < scenePts.length; i += 3) {
      local.push(round1(scenePts[i] - cx), round1(scenePts[i + 1] - cy), Math.round(scenePts[i + 2] * 100) / 100);
    }
    const pad = style.size;
    return new InkStroke({
      ...extra,
      points: local,
      size: style.size,
      thinning: style.thinning,
      simulatePressure: style.simulatePressure,
      highlighter: style.highlighter,
      fill,
      opacity: style.highlighter ? 0.38 : 1,
      left: cx,
      top: cy,
      width: b.maxX - b.minX + pad * 2,
      height: b.maxY - b.minY + pad * 2,
    });
  }

  get style(): InkStyle {
    return { size: this.size, thinning: this.thinning, simulatePressure: this.simulatePressure, highlighter: this.highlighter };
  }

  path2d(): Path2D {
    const key = `${this.points.length}:${this.size}`;
    if (!this._p2d || this._p2dKey !== key) {
      this._p2d = outlineToPath2D(outline(this.points, this.style));
      this._p2dKey = key;
    }
    return this._p2d;
  }

  _render(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = this.fill as string;
    ctx.fill(this.path2d());
  }

  /** Convert a scene point into this object's local (points) space. */
  toLocal(x: number, y: number) {
    const m = this.calcTransformMatrix();
    const det = m[0] * m[3] - m[1] * m[2];
    const dx = x - m[4];
    const dy = y - m[5];
    return { x: (m[3] * dx - m[2] * dy) / det, y: (-m[1] * dx + m[0] * dy) / det };
  }

  localToScene(x: number, y: number) {
    const m = this.calcTransformMatrix();
    return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
  }

  get avgScale() {
    return (Math.abs(this.scaleX) + Math.abs(this.scaleY)) / 2;
  }

  /** Does a circle (scene coords) touch this stroke? */
  hitsCircle(x: number, y: number, r: number): boolean {
    const p = this.toLocal(x, y);
    const rr = r / this.avgScale + this.size / 2;
    const rr2 = rr * rr;
    const pts = this.points;
    if (pts.length === 3) return (pts[0] - p.x) ** 2 + (pts[1] - p.y) ** 2 <= rr2;
    for (let i = 3; i < pts.length; i += 3) {
      if (distToSegmentSq(p.x, p.y, pts[i - 3], pts[i - 2], pts[i], pts[i + 1]) <= rr2) return true;
    }
    return false;
  }

  /** Scene-space copy of the points (with the object's transform applied). */
  scenePoints(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.points.length; i += 3) {
      const s = this.localToScene(this.points[i], this.points[i + 1]);
      out.push(s.x, s.y, this.points[i + 2]);
    }
    return out;
  }
}

/* ------------------------------------------------------------------ */
/* Maths: rendered LaTeX that can be re-edited                         */
/* ------------------------------------------------------------------ */

export class MathObject extends FabricImage {
  static type = 'MathObject';
  static customProperties = [...BASE_PROPS, 'latex', 'mathColor', 'mathSize'];
  declare latex: string;
  declare mathColor: string;
  declare mathSize: number;

  static async create(latex: string, opts: { color: string; size?: number; left?: number; top?: number; scale?: number }) {
    const size = opts.size ?? 32;
    const { svg } = await texToSvg(latex, { fontSize: size * MATH_RENDER_SCALE, color: opts.color });
    const url = svgToDataUrl(svg);
    const img = await loadImg(url);
    const s = (opts.scale ?? 1) / MATH_RENDER_SCALE;
    return new MathObject(img, {
      latex,
      mathColor: opts.color,
      mathSize: size,
      kind: 'math',
      left: opts.left ?? 0,
      top: opts.top ?? 0,
      scaleX: s,
      scaleY: s,
    } as any);
  }

  /** Re-render in place with new LaTeX/colour, keeping position and visual scale. */
  async update(latex: string, color = this.mathColor) {
    const { svg } = await texToSvg(latex, { fontSize: this.mathSize * MATH_RENDER_SCALE, color });
    const img = await loadImg(svgToDataUrl(svg));
    const center = this.getCenterPoint();
    this.setElement(img);
    this.latex = latex;
    this.mathColor = color;
    this.setPositionByOrigin(center, 'center', 'center');
    this.setCoords();
    this.dirty = true;
  }
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = url;
  });
}

/* ------------------------------------------------------------------ */
/* Images (pictures and PDF pages)                                      */
/* ------------------------------------------------------------------ */

export class BoardImage extends FabricImage {
  static type = 'BoardImage';
  static customProperties = [...BASE_PROPS, 'assetId', 'pdfName', 'pdfPage'];
  declare assetId?: string;
}

/* ------------------------------------------------------------------ */
/* Line and arrow                                                       */
/* ------------------------------------------------------------------ */

export class LineShape extends FabricObject {
  static type = 'LineShape';
  static customProperties = [...BASE_PROPS, 'x1', 'y1', 'x2', 'y2', 'arrowEnd', 'arrowStart', 'dashed'];
  declare x1: number;
  declare y1: number;
  declare x2: number;
  declare y2: number;
  declare arrowEnd: boolean;
  declare arrowStart: boolean;
  declare dashed: boolean;

  constructor(options: Record<string, any> = {}) {
    super({ strokeUniform: true, objectCaching: false, fill: '', ...options } as any);
    this.arrowEnd ??= false;
    this.arrowStart ??= false;
    this.dashed ??= false;
  }

  /** Create from two scene points. */
  static between(ax: number, ay: number, bx: number, by: number, opts: Record<string, any>) {
    const cx = (ax + bx) / 2;
    const cy = (ay + by) / 2;
    return new LineShape({
      ...opts,
      left: cx,
      top: cy,
      x1: ax - cx,
      y1: ay - cy,
      x2: bx - cx,
      y2: by - cy,
      width: Math.max(1, Math.abs(bx - ax)),
      height: Math.max(1, Math.abs(by - ay)),
    });
  }

  _render(ctx: CanvasRenderingContext2D) {
    // Scale endpoints by the actual box (the box may have been resized).
    const sx = this.width / Math.max(1, Math.abs(this.x2 - this.x1) || 1);
    const sy = this.height / Math.max(1, Math.abs(this.y2 - this.y1) || 1);
    const x1 = this.x1 * (Math.abs(this.x2 - this.x1) < 1 ? 1 : sx);
    const y1 = this.y1 * (Math.abs(this.y2 - this.y1) < 1 ? 1 : sy);
    const x2 = this.x2 * (Math.abs(this.x2 - this.x1) < 1 ? 1 : sx);
    const y2 = this.y2 * (Math.abs(this.y2 - this.y1) < 1 ? 1 : sy);
    ctx.save();
    // undo object scale for the stroke width so lines stay even (strokeUniform)
    const lw = this.strokeWidth;
    ctx.lineWidth = lw / ((Math.abs(this.scaleX) + Math.abs(this.scaleY)) / 2);
    ctx.strokeStyle = this.stroke as string;
    ctx.fillStyle = this.stroke as string;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (this.dashed) ctx.setLineDash([ctx.lineWidth * 3, ctx.lineWidth * 2.5]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    const head = (fx: number, fy: number, tx: number, ty: number) => {
      // draw arrow head in screen-consistent proportions
      const sxAbs = Math.abs(this.scaleX) || 1;
      const syAbs = Math.abs(this.scaleY) || 1;
      const dx = (tx - fx) * sxAbs;
      const dy = (ty - fy) * syAbs;
      const len = Math.hypot(dx, dy) || 1;
      const L = Math.min(len * 0.45, 10 + lw * 3.2);
      const W = L * 0.55;
      const ux = dx / len;
      const uy = dy / len;
      const pts = [
        [0, 0],
        [-L * ux + W * uy, -L * uy - W * ux],
        [-L * ux * 0.78, -L * uy * 0.78],
        [-L * ux - W * uy, -L * uy + W * ux],
      ].map(([x, y]) => [tx + x / sxAbs, ty + y / syAbs]);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      ctx.fill();
    };
    if (this.arrowEnd) head(x1, y1, x2, y2);
    if (this.arrowStart) head(x2, y2, x1, y1);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Graph / coordinate axes                                              */
/* ------------------------------------------------------------------ */

export interface GraphFn {
  expr: string;
  color: string;
}

export class GraphObject extends FabricObject {
  static type = 'GraphObject';
  static customProperties = [...BASE_PROPS, 'fns', 'xMin', 'xMax', 'yMin', 'yMax', 'showGrid', 'axisColor', 'gridColor', 'labelAxes', 'showKey', 'showPoints'];
  declare fns: GraphFn[];
  declare xMin: number;
  declare xMax: number;
  declare yMin: number;
  declare yMax: number;
  declare showGrid: boolean;
  declare axisColor: string;
  declare gridColor: string;
  declare labelAxes: boolean;
  declare showKey: boolean;
  /** Mark where curves cross the axes, their turning points and where they meet. */
  declare showPoints: boolean;
  private _parsed?: { key: string; list: (ParsedGraph | null)[] };
  private _points?: { key: string; list: KeyPoint[] };

  constructor(options: Record<string, any> = {}) {
    super({ width: 480, height: 360, strokeWidth: 0, fill: '', ...options } as any);
    this.fns ??= [];
    this.xMin ??= -5;
    this.xMax ??= 5;
    this.yMin ??= -4;
    this.yMax ??= 4;
    this.showGrid ??= true;
    this.axisColor ??= '#1d2433';
    this.gridColor ??= 'rgba(80, 100, 130, 0.16)';
    this.labelAxes ??= true;
    this.showKey ??= true;
    this.showPoints ??= false;
    this.kind ??= 'graph';
  }

  parsed(): (ParsedGraph | null)[] {
    const key = this.fns.map((f) => f.expr).join('\u0001');
    if (!this._parsed || this._parsed.key !== key) {
      this._parsed = {
        key,
        list: this.fns.map((f) => {
          try {
            return parseGraph(f.expr);
          } catch {
            return null;
          }
        }),
      };
    }
    return this._parsed.list;
  }

  _render(ctx: CanvasRenderingContext2D) {
    const w = this.width;
    const h = this.height;
    const { xMin, xMax, yMin, yMax } = this;
    const X = (x: number) => -w / 2 + ((x - xMin) / (xMax - xMin)) * w;
    const Y = (y: number) => h / 2 - ((y - yMin) / (yMax - yMin)) * h;
    const scale = (Math.abs(this.scaleX) + Math.abs(this.scaleY)) / 2 || 1;
    const px = 1 / scale; // one screen-ish pixel in local units
    ctx.save();
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.clip();

    const step = niceStep(xMax - xMin, w / 70);
    const stepY = niceStep(yMax - yMin, h / 55);
    if (this.showGrid) {
      ctx.strokeStyle = this.gridColor;
      ctx.lineWidth = px;
      ctx.beginPath();
      for (let x = Math.ceil(xMin / step) * step; x <= xMax + 1e-9; x += step) {
        ctx.moveTo(X(x), -h / 2);
        ctx.lineTo(X(x), h / 2);
      }
      for (let y = Math.ceil(yMin / stepY) * stepY; y <= yMax + 1e-9; y += stepY) {
        ctx.moveTo(-w / 2, Y(y));
        ctx.lineTo(w / 2, Y(y));
      }
      ctx.stroke();
    }

    // axes
    const ax = Math.min(Math.max(0, xMin), xMax);
    const ay = Math.min(Math.max(0, yMin), yMax);
    ctx.strokeStyle = this.axisColor;
    ctx.fillStyle = this.axisColor;
    ctx.lineWidth = 1.6 * px;
    ctx.beginPath();
    ctx.moveTo(-w / 2, Y(ay));
    ctx.lineTo(w / 2, Y(ay));
    ctx.moveTo(X(ax), h / 2);
    ctx.lineTo(X(ax), -h / 2);
    ctx.stroke();
    // arrow tips
    const tip = 7 * px;
    ctx.beginPath();
    ctx.moveTo(w / 2, Y(ay));
    ctx.lineTo(w / 2 - tip * 1.6, Y(ay) - tip * 0.8);
    ctx.lineTo(w / 2 - tip * 1.6, Y(ay) + tip * 0.8);
    ctx.closePath();
    ctx.moveTo(X(ax), -h / 2);
    ctx.lineTo(X(ax) - tip * 0.8, -h / 2 + tip * 1.6);
    ctx.lineTo(X(ax) + tip * 0.8, -h / 2 + tip * 1.6);
    ctx.closePath();
    ctx.fill();

    // ticks and labels
    ctx.font = `${12 * px}px Inter Variable, Inter, system-ui, sans-serif`;
    ctx.lineWidth = 1.2 * px;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const fmt = (v: number) => {
      const r = Math.round(v * 1e6) / 1e6;
      return String(r).replace('-', '−');
    };
    for (let x = Math.ceil(xMin / step) * step; x <= xMax + 1e-9; x += step) {
      if (Math.abs(x - ax) < step / 2) continue;
      if (X(x) > w / 2 - 18 * px) continue;
      ctx.beginPath();
      ctx.moveTo(X(x), Y(ay) - 4 * px);
      ctx.lineTo(X(x), Y(ay) + 4 * px);
      ctx.stroke();
      if (this.labelAxes) ctx.fillText(fmt(x), X(x), Y(ay) + 6 * px);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let y = Math.ceil(yMin / stepY) * stepY; y <= yMax + 1e-9; y += stepY) {
      if (Math.abs(y - ay) < stepY / 2) continue;
      if (Y(y) < -h / 2 + 18 * px) continue;
      ctx.beginPath();
      ctx.moveTo(X(ax) - 4 * px, Y(y));
      ctx.lineTo(X(ax) + 4 * px, Y(y));
      ctx.stroke();
      if (this.labelAxes) ctx.fillText(fmt(y), X(ax) - 7 * px, Y(y));
    }
    if (this.labelAxes) {
      ctx.font = `italic ${15 * px}px "Times New Roman", serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('x', w / 2 - 4 * px, Y(ay) - 6 * px);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('y', X(ax) + 8 * px, -h / 2 + 2 * px);
      ctx.font = `${12 * px}px Inter Variable, Inter, system-ui, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText('O', X(ax) - 5 * px, Y(ay) + 5 * px);
    }

    // curves
    const parsed = this.parsed();
    ctx.lineWidth = 2.6 * px;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    parsed.forEach((g, i) => {
      if (!g) return;
      ctx.strokeStyle = this.fns[i].color;
      ctx.beginPath();
      if (g.kind === 'x') {
        const c = g.fn(0);
        ctx.moveTo(X(c), -h / 2);
        ctx.lineTo(X(c), h / 2);
        ctx.stroke();
        return;
      }
      const n = Math.max(200, Math.round(w * scale * 1.5));
      const yRange = yMax - yMin;
      let pen = false;
      let prevY = NaN;
      for (let k = 0; k <= n; k++) {
        const x = xMin + ((xMax - xMin) * k) / n;
        const y = g.fn(x);
        const ok = Number.isFinite(y) && Math.abs(y - (yMin + yMax) / 2) < yRange * 50;
        // break the line at asymptotes (big jumps)
        const jump = pen && Number.isFinite(prevY) && Math.abs(y - prevY) > yRange * 2;
        if (!ok || jump) {
          pen = false;
          prevY = y;
          if (!ok) continue;
        }
        const cy = Math.max(-h * 4, Math.min(h * 4, Y(y)));
        if (!pen) {
          ctx.moveTo(X(x), cy);
          pen = true;
        } else ctx.lineTo(X(x), cy);
        prevY = y;
      }
      ctx.stroke();
    });
    if (this.showPoints) this.renderPoints(ctx, X, Y, px);
    if (this.showKey) this.renderKey(ctx, parsed, px);
    ctx.restore();
  }

  /** The key points of the curves (cached until the curves or the view change). */
  keyPoints(): KeyPoint[] {
    const key = [this.fns.map((f) => f.expr).join('\u0001'), this.xMin, this.xMax, this.yMin, this.yMax].join('|');
    if (!this._points || this._points.key !== key) {
      const fns = this.parsed()
        .filter((g): g is ParsedGraph => !!g && g.kind === 'y')
        .map((g) => g.fn);
      this._points = { key, list: keyPoints(fns, this) };
    }
    return this._points.list;
  }

  private renderPoints(ctx: CanvasRenderingContext2D, X: (x: number) => number, Y: (y: number) => number, px: number) {
    const pts = this.keyPoints();
    if (!pts.length) return;
    const dark = luminance(this.axisColor) > 0.5;
    const halo = dark ? 'rgba(20, 24, 32, 0.9)' : 'rgba(255, 255, 255, 0.92)';
    ctx.font = `600 ${12 * px}px Inter Variable, Inter, system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const hits = (b: { x: number; y: number; w: number; h: number }) =>
      placed.some((p) => b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y);
    for (const p of pts) {
      const cx = X(p.x);
      const cy = Y(p.y);
      ctx.fillStyle = this.axisColor;
      ctx.strokeStyle = halo;
      ctx.lineWidth = 2.5 * px;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.2 * px, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
      // label: try above right, then below right, above left, below left
      const text = `(${nice(p.x)}, ${nice(p.y)})`;
      const tw = ctx.measureText(text).width;
      const th = 14 * px;
      const gap = 7 * px;
      const spots = [
        { x: cx + gap, y: cy - gap - th },
        { x: cx + gap, y: cy + gap },
        { x: cx - gap - tw, y: cy - gap - th },
        { x: cx - gap - tw, y: cy + gap },
      ];
      const spot = spots.find((b) => !hits({ ...b, w: tw, h: th })) ?? spots[0];
      placed.push({ ...spot, w: tw, h: th });
      ctx.textAlign = 'left';
      ctx.lineWidth = 3.5 * px;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, spot.x, spot.y + th / 2);
      ctx.fillText(text, spot.x, spot.y + th / 2);
    }
  }

  /**
   * The curve point nearest a local point (origin at the graph's centre), if one is within `tol`
   * local units vertically. Used to show coordinates when pointing at a curve.
   */
  traceAt(lx: number, ly: number, tol: number): { x: number; y: number; lx: number; ly: number; color: string } | null {
    const w = this.width;
    const h = this.height;
    if (Math.abs(lx) > w / 2 || Math.abs(ly) > h / 2) return null;
    const x = this.xMin + ((lx + w / 2) / w) * (this.xMax - this.xMin);
    const toLy = (y: number) => h / 2 - ((y - this.yMin) / (this.yMax - this.yMin)) * h;
    let best: { x: number; y: number; lx: number; ly: number; color: string } | null = null;
    let bestD = tol;
    this.parsed().forEach((g, i) => {
      if (!g || g.kind !== 'y') return;
      const y = g.fn(x);
      if (!Number.isFinite(y)) return;
      const cy = toLy(y);
      const d = Math.abs(cy - ly);
      if (d <= bestD && Math.abs(cy) <= h / 2) {
        bestD = d;
        best = { x, y, lx, ly: cy, color: this.fns[i].color };
      }
    });
    return best;
  }

  /** A small key in the top corner: each curve's equation in its colour. */
  private renderKey(ctx: CanvasRenderingContext2D, parsed: (ParsedGraph | null)[], px: number) {
    const rows = parsed.map((g, i) => (g ? { text: texToPlain(g.label), color: this.fns[i].color } : null)).filter((r): r is { text: string; color: string } => !!r);
    if (!rows.length) return;
    const w = this.width;
    const h = this.height;
    const fs = 13 * px;
    const lh = 19 * px;
    const pad = 7 * px;
    const sw = 16 * px;
    ctx.font = `${fs}px Inter Variable, Inter, system-ui, sans-serif`;
    const tw = Math.min(w * 0.6, Math.max(...rows.map((r) => ctx.measureText(r.text).width)));
    const bw = pad * 3 + sw + tw;
    const bh = pad * 2 + lh * rows.length - (lh - fs);
    const x0 = w / 2 - bw - 6 * px;
    const y0 = -h / 2 + 6 * px;
    const dark = luminance(this.axisColor) > 0.5; // light axes mean dark paper
    ctx.fillStyle = dark ? 'rgba(20, 24, 32, 0.82)' : 'rgba(255, 255, 255, 0.86)';
    ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(20, 30, 50, 0.12)';
    ctx.lineWidth = px;
    ctx.beginPath();
    ctx.roundRect(x0, y0, bw, bh, 6 * px);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    rows.forEach((r, i) => {
      const cy = y0 + pad + fs / 2 + i * lh;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.6 * px;
      ctx.beginPath();
      ctx.moveTo(x0 + pad, cy);
      ctx.lineTo(x0 + pad + sw, cy);
      ctx.stroke();
      ctx.fillStyle = this.axisColor;
      ctx.fillText(r.text, x0 + pad * 2 + sw, cy, tw);
    });
  }
}

function luminance(color: string): number {
  let rgb: number[] | undefined;
  const hex = /^#([0-9a-f]{6})/i.exec(color)?.[1];
  if (hex) rgb = [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16));
  else rgb = /(\d+)\D+(\d+)\D+(\d+)/.exec(color)?.slice(1, 4).map(Number);
  if (!rgb) return 0;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

export function niceStep(range: number, maxTicks: number) {
  const raw = range / Math.max(2, maxTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * mag;
}

/* ------------------------------------------------------------------ */
/* Sticky note                                                          */
/* ------------------------------------------------------------------ */

export class StickyNote extends Textbox {
  static type = 'StickyNote';
  static customProperties = [...BASE_PROPS, 'noteColor'];
  declare noteColor: string;

  constructor(text: string, options: Record<string, any> = {}) {
    super(text, {
      width: 220,
      fontSize: 20,
      lineHeight: 1.25,
      fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
      fill: '#2a2414',
      padding: 16,
      splitByGrapheme: false,
      ...options,
    } as any);
    this.noteColor ??= '#fde68a';
    this.kind ??= 'sticky';
    this.objectCaching = false;
  }

  _renderBackground(ctx: CanvasRenderingContext2D) {
    const pad = 16;
    const w = this.width + pad * 2;
    const h = Math.max(this.height + pad * 2, 120);
    const x = -this.width / 2 - pad;
    const y = -this.height / 2 - pad;
    ctx.save();
    ctx.shadowColor = 'rgba(30, 30, 20, 0.18)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = this.noteColor;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Embedded interactive animation                                       */
/* ------------------------------------------------------------------ */

export class EmbedObject extends FabricObject {
  static type = 'EmbedObject';
  static customProperties = [...BASE_PROPS, 'animId', 'params'];
  declare animId: string;
  declare params: Record<string, number>;
  /** Set by the animation host to draw the live frame. */
  static drawFrame: ((obj: EmbedObject, ctx: CanvasRenderingContext2D) => void) | null = null;

  constructor(options: Record<string, any> = {}) {
    super({ width: 560, height: 380, strokeWidth: 0, objectCaching: false, fill: '', ...options } as any);
    this.params ??= {};
    this.kind ??= 'embed';
  }

  _render(ctx: CanvasRenderingContext2D) {
    const w = this.width;
    const h = this.height;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.0)';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    if (EmbedObject.drawFrame) EmbedObject.drawFrame(this, ctx);
    ctx.restore();
  }
}

for (const cls of [InkStroke, MathObject, BoardImage, LineShape, GraphObject, StickyNote, EmbedObject]) {
  classRegistry.setClass(cls);
}

declare module 'fabric' {
  interface FabricObject {
    oid?: string;
    kind?: string;
    author?: 'user' | 'tutor';
  }
}

function round1(v: number) {
  return Math.round(v * 10) / 10;
}

export type AnyOptions = TOptions<Record<string, any>>;
