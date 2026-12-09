export interface ParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format?: (v: number) => string;
}

export interface AnimTheme {
  ink: string;
  muted: string;
  grid: string;
  paper: string;
  blue: string;
  red: string;
  green: string;
  orange: string;
  purple: string;
  dark: boolean;
}

export interface AnimationDef {
  id: string;
  title: string;
  subject: 'Maths' | 'Further Maths' | 'Physics' | 'Tools';
  /** A see-through measuring tool rather than a framed animation. */
  tool?: boolean;
  description: string;
  width: number;
  height: number;
  params: ParamDef[];
  /** If set, the animation has a play button; `t` advances in seconds while playing. */
  playable?: boolean;
  /** Param advanced while playing (instead of / as well as time), units per second. */
  driveParam?: { key: string; perSecond: number; wrap?: boolean };
  autoplay?: boolean;
  /** Keep true time while playing (a timer): no smoothing cap, and catches up after the tab was hidden. */
  realTime?: boolean;
  /** Draw into a box from (0,0) to (w,h). */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, p: Record<string, number>, th: AnimTheme): void;
}

/** Maps maths coordinates into a pixel box, with helpers for axes. */
export class Frame {
  constructor(
    public x: number,
    public y: number,
    public w: number,
    public h: number,
    public xMin: number,
    public xMax: number,
    public yMin: number,
    public yMax: number,
  ) {}
  X(v: number) {
    return this.x + ((v - this.xMin) / (this.xMax - this.xMin)) * this.w;
  }
  Y(v: number) {
    return this.y + this.h - ((v - this.yMin) / (this.yMax - this.yMin)) * this.h;
  }
  get sx() {
    return this.w / (this.xMax - this.xMin);
  }
  get sy() {
    return this.h / (this.yMax - this.yMin);
  }

  axes(ctx: CanvasRenderingContext2D, th: AnimTheme, opts: { xTicks?: number[]; yTicks?: number[]; xLabels?: string[]; yLabels?: string[]; grid?: boolean; xName?: string; yName?: string } = {}) {
    ctx.save();
    if (opts.grid) {
      ctx.strokeStyle = th.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const t of opts.xTicks ?? []) {
        ctx.moveTo(this.X(t), this.y);
        ctx.lineTo(this.X(t), this.y + this.h);
      }
      for (const t of opts.yTicks ?? []) {
        ctx.moveTo(this.x, this.Y(t));
        ctx.lineTo(this.x + this.w, this.Y(t));
      }
      ctx.stroke();
    }
    const ox = this.X(Math.min(Math.max(0, this.xMin), this.xMax));
    const oy = this.Y(Math.min(Math.max(0, this.yMin), this.yMax));
    ctx.strokeStyle = th.ink;
    ctx.fillStyle = th.ink;
    ctx.lineWidth = 1.5;
    arrow(ctx, this.x - 4, oy, this.x + this.w + 6, oy, 7);
    arrow(ctx, ox, this.y + this.h + 4, ox, this.y - 6, 7);
    ctx.font = '12px Inter Variable, Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    (opts.xTicks ?? []).forEach((t, i) => {
      ctx.beginPath();
      ctx.moveTo(this.X(t), oy - 3);
      ctx.lineTo(this.X(t), oy + 3);
      ctx.stroke();
      const lab = opts.xLabels?.[i];
      if (lab) ctx.fillText(lab, this.X(t), oy + 6);
    });
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    (opts.yTicks ?? []).forEach((t, i) => {
      ctx.beginPath();
      ctx.moveTo(ox - 3, this.Y(t));
      ctx.lineTo(ox + 3, this.Y(t));
      ctx.stroke();
      const lab = opts.yLabels?.[i];
      if (lab) ctx.fillText(lab, ox - 6, this.Y(t));
    });
    ctx.font = 'italic 14px "Times New Roman", serif';
    if (opts.xName) {
      ctx.textAlign = 'left';
      ctx.fillText(opts.xName, this.x + this.w + 10, oy);
    }
    if (opts.yName) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(opts.yName, ox, this.y - 9);
    }
    ctx.restore();
  }

  curve(ctx: CanvasRenderingContext2D, f: (x: number) => number, from = this.xMin, to = this.xMax, n = 240) {
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= n; i++) {
      const x = from + ((to - from) * i) / n;
      const y = f(x);
      if (!Number.isFinite(y)) {
        pen = false;
        continue;
      }
      const py = Math.max(this.y - 2000, Math.min(this.y + this.h + 2000, this.Y(y)));
      if (pen) ctx.lineTo(this.X(x), py);
      else ctx.moveTo(this.X(x), py);
      pen = true;
    }
    ctx.stroke();
  }
}

export function arrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, head = 9) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(a) * head * 0.6, y2 - Math.sin(a) * head * 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(a - 0.42) * head, y2 - Math.sin(a - 0.42) * head);
  ctx.lineTo(x2 - Math.cos(a + 0.42) * head, y2 - Math.sin(a + 0.42) * head);
  ctx.closePath();
  ctx.fill();
}

export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, opts: { align?: CanvasTextAlign; base?: CanvasTextBaseline; size?: number; italic?: boolean; bold?: boolean } = {}) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.base ?? 'middle';
  const size = opts.size ?? 13;
  ctx.font = opts.italic
    ? `italic ${size + 2}px "Times New Roman", serif`
    : `${opts.bold ? 650 : 500} ${size}px Inter Variable, Inter, system-ui, sans-serif`;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export const fmt = (v: number, dp = 2) => (Math.round(v * 10 ** dp) / 10 ** dp).toFixed(dp).replace('-', '−');
