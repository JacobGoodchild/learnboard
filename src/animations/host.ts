import { Point } from 'fabric';
import { Pause, Play, RotateCcw } from 'lucide';
import type { Board } from '../board/board';
import { EmbedObject } from '../board/objects';
import { debounce } from '../core/events';
import { h, icon, clear } from '../ui/dom';
import { dialog } from '../ui/overlays';
import { ANIMATIONS, getAnimation, themeFor } from './library';
import type { AnimationDef } from './types';

interface RunState {
  t: number;
  playing: boolean;
}

/** Runs the interactive animations that live on the board, and shows their controls. */
export class AnimationHost {
  private state = new WeakMap<EmbedObject, RunState>();
  private raf = 0;
  private last = 0;
  private ctl: HTMLElement | null = null;
  private ctlFor: EmbedObject | null = null;
  private commitSoon: () => void;

  constructor(private board: Board, private stageEl: HTMLElement) {
    this.commitSoon = debounce(() => board.commit(), 500);
    EmbedObject.drawFrame = (obj, ctx) => this.draw(obj, ctx);
    board.on('selection', (sel) => {
      const one = sel.length === 1 && sel[0] instanceof EmbedObject ? (sel[0] as EmbedObject) : null;
      if (one) this.showControls(one);
      else this.hideControls();
    });
    board.on('embedDblClick', (o) => this.showControls(o));
    board.on('viewport', () => this.positionControls());
    board.canvas.on('object:moving', () => this.positionControls());
    board.canvas.on('object:scaling', () => this.positionControls());
    board.canvas.on('object:modified', () => this.positionControls());
    board.canvas.on('object:added', ({ target }) => {
      if (target instanceof EmbedObject) {
        const def = getAnimation(target.animId);
        if (def?.autoplay && !this.state.has(target)) this.state.set(target, { t: 0, playing: true });
        this.ensureLoop();
      }
    });
  }

  private st(obj: EmbedObject): RunState {
    let s = this.state.get(obj);
    if (!s) {
      s = { t: 0, playing: !!getAnimation(obj.animId)?.autoplay };
      this.state.set(obj, s);
    }
    return s;
  }

  private draw(obj: EmbedObject, ctx: CanvasRenderingContext2D) {
    const def = getAnimation(obj.animId);
    const w = obj.width;
    const hh = obj.height;
    const th = themeFor(this.board.paper);
    ctx.save();
    if (def?.tool) {
      ctx.translate(-w / 2, -hh / 2);
      ctx.scale(w / def.width, hh / def.height);
      def.draw(ctx, def.width, def.height, 0, {}, th);
      ctx.restore();
      return;
    }
    // card background so the animation reads as one object
    ctx.fillStyle = th.paper;
    ctx.strokeStyle = th.dark ? 'rgba(255,255,255,0.12)' : 'rgba(30,40,60,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -hh / 2, w, hh, 12);
    ctx.fill();
    ctx.stroke();
    ctx.translate(-w / 2, -hh / 2);
    if (!def) {
      ctx.fillStyle = th.muted;
      ctx.font = '14px sans-serif';
      ctx.fillText(`Unknown animation: ${obj.animId}`, 20, 30);
    } else {
      const params = this.params(obj, def);
      ctx.beginPath();
      ctx.rect(0, 0, w, hh);
      ctx.clip();
      ctx.scale(w / def.width, hh / def.height);
      def.draw(ctx, def.width, def.height, this.st(obj).t, params, th);
    }
    ctx.restore();
  }

  params(obj: EmbedObject, def: AnimationDef): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of def.params) out[p.key] = obj.params?.[p.key] ?? p.value;
    return out;
  }

  private ensureLoop() {
    if (this.raf) return;
    this.last = performance.now();
    const tick = (now: number) => {
      const raw = Math.max(0, (now - this.last) / 1000);
      const dt = Math.min(0.1, raw);
      this.last = now;
      let any = false;
      for (const o of this.board.canvas.getObjects()) {
        if (!(o instanceof EmbedObject)) continue;
        const s = this.st(o);
        if (!s.playing) continue;
        any = true;
        const def = getAnimation(o.animId);
        s.t += def?.realTime ? raw : dt;
        if (def?.driveParam) {
          const d = def.driveParam;
          const p = def.params.find((x) => x.key === d.key)!;
          let v = (o.params[d.key] ?? p.value) + d.perSecond * dt;
          if (v > p.max) v = d.wrap ? p.min + (v - p.max) : p.max;
          o.params = { ...o.params, [d.key]: v };
          if (this.ctlFor === o) this.syncSlider(d.key, v);
        }
      }
      if (any) {
        this.board.canvas.requestRenderAll();
        this.raf = requestAnimationFrame(tick);
      } else this.raf = 0;
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Add an animation to the board. */
  insert(id: string, params: Record<string, number> = {}, at?: { x: number; y: number }, origin: 'center' | 'topleft' = 'center') {
    const def = getAnimation(id);
    if (!def) return null;
    const obj = new EmbedObject({ animId: def.id, params: { ...params }, width: def.width, height: def.height });
    const c = at ?? this.board.viewCenter();
    if (origin === 'topleft') obj.setPositionByOrigin(new Point(c.x, c.y), 'left', 'top');
    else obj.set({ left: c.x, top: c.y });
    this.state.set(obj, { t: 0, playing: !!def.autoplay });
    return obj;
  }

  /* ---------------- controls ---------------- */

  private sliders = new Map<string, { input: HTMLInputElement; out: HTMLOutputElement; def: AnimationDef['params'][number] }>();

  private syncSlider(key: string, v: number) {
    const s = this.sliders.get(key);
    if (!s) return;
    s.input.value = String(v);
    s.out.textContent = s.def.format ? s.def.format(Math.round(v / s.def.step) * s.def.step) : String(v);
  }

  showControls(obj: EmbedObject) {
    const def = getAnimation(obj.animId);
    this.hideControls();
    if (!def || def.tool) return;
    this.ctlFor = obj;
    const s = this.st(obj);
    this.sliders.clear();
    const playBtn = h('button', { class: 'icon-btn', style: 'width:32px;height:32px', 'aria-label': 'Play or pause' });
    const setPlayIcon = () => {
      clear(playBtn);
      playBtn.append(icon(s.playing ? Pause : Play, 17));
    };
    playBtn.onclick = () => {
      s.playing = !s.playing;
      setPlayIcon();
      this.ensureLoop();
    };
    setPlayIcon();
    const reset = h('button', {
      class: 'icon-btn',
      style: 'width:32px;height:32px',
      'aria-label': 'Reset',
      'data-tip': 'Reset',
      onclick: () => {
        s.t = 0;
        obj.params = {};
        for (const p of def.params) this.syncSlider(p.key, p.value);
        this.board.canvas.requestRenderAll();
        this.commitSoon();
      },
    }, icon(RotateCcw, 16));
    const params = this.params(obj, def);
    const rows = def.params.map((p) => {
      const out = h('output') as HTMLOutputElement;
      const input = h('input', {
        type: 'range',
        min: String(p.min),
        max: String(p.max),
        step: String(p.step),
        value: String(params[p.key]),
        'aria-label': p.label,
        oninput: () => {
          const v = parseFloat(input.value);
          obj.params = { ...obj.params, [p.key]: v };
          out.textContent = p.format ? p.format(v) : String(v);
          this.board.canvas.requestRenderAll();
          this.commitSoon();
        },
      }) as HTMLInputElement;
      out.textContent = p.format ? p.format(params[p.key]) : String(params[p.key]);
      this.sliders.set(p.key, { input, out, def: p });
      return h('div', { class: 'param' }, h('label', null, p.label), out, input);
    });
    this.ctl = h(
      'div',
      { class: 'embed-ctl panel' },
      h('div', { class: 'head' }, h('span', { class: 't' }, def.title), def.playable || def.driveParam ? playBtn : null, reset),
      ...rows,
    );
    // keep pointer events on the panel from reaching the board
    this.ctl.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.stageEl.append(this.ctl);
    this.positionControls();
  }

  hideControls() {
    this.ctl?.remove();
    this.ctl = null;
    this.ctlFor = null;
  }

  private positionControls() {
    if (!this.ctl || !this.ctlFor) return;
    const o = this.ctlFor;
    if (!this.board.canvas.getObjects().includes(o)) return this.hideControls();
    const r = o.getBoundingRect();
    const v = this.board.canvas.viewportTransform;
    const sx = r.left * v[0] + v[4];
    const sy = r.top * v[3] + v[5];
    const sw = r.width * v[0];
    const sh = r.height * v[3];
    const host = this.stageEl.getBoundingClientRect();
    const pw = this.ctl.offsetWidth || 300;
    const ph = this.ctl.offsetHeight || 200;
    // prefer to the right of the animation, else below, clamped to the board
    let x = sx + sw + 14;
    let y = sy;
    if (x + pw > host.width - 12) {
      x = sx + sw / 2 - pw / 2;
      y = sy + sh + 14;
      if (y + ph > host.height - 12) y = sy - ph - 14;
    }
    x = Math.max(70, Math.min(host.width - pw - 12, x));
    y = Math.max(60, Math.min(host.height - ph - 70, y));
    this.ctl.style.left = x + 'px';
    this.ctl.style.top = y + 'px';
  }

  /** The gallery for choosing an animation. */
  openGallery(onPick: (def: AnimationDef) => void) {
    const d = dialog('Animations & tools', { wide: true });
    const th = themeFor(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    const grid = h('div', { class: 'anim-grid' });
    for (const def of ANIMATIONS) {
      const cv = h('canvas') as HTMLCanvasElement;
      const card = h('button', { class: 'anim-card', onclick: () => { d.close(); onPick(def); } },
        cv,
        h('div', { class: 'info' }, h('span', { class: 'tag' }, def.subject), h('div', { class: 't' }, def.title), h('div', { class: 'd' }, def.description)),
      );
      grid.append(card);
      requestAnimationFrame(() => {
        const dpr = window.devicePixelRatio || 1;
        const cw = cv.clientWidth;
        const ch = cv.clientHeight;
        cv.width = cw * dpr;
        cv.height = ch * dpr;
        const ctx = cv.getContext('2d')!;
        ctx.scale(dpr, dpr);
        ctx.fillStyle = th.paper;
        ctx.fillRect(0, 0, cw, ch);
        const s = Math.min(cw / def.width, ch / def.height);
        ctx.translate((cw - def.width * s) / 2, (ch - def.height * s) / 2);
        ctx.scale(s, s);
        const p: Record<string, number> = {};
        for (const x of def.params) p[x.key] = x.value;
        def.draw(ctx, def.width, def.height, 2.2, p, th);
      });
    }
    d.body.append(
      h('p', { style: 'margin:0 0 14px;color:var(--text-2);font-size:14px' }, 'Drop an interactive animation or a measuring tool onto the board. Select an animation to get its sliders; you can draw on top of it too.'),
      grid,
    );
    d.foot.remove();
  }
}
