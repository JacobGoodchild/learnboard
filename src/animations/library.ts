import { timer } from './timer';
import { binomial, maclaurin, newton } from './extra';
import { normal, transforms } from './more';
import { protractor, ruler } from './tools';
import { Frame, arrow, fmt, label, type AnimationDef, type AnimTheme } from './types';

const TAU = Math.PI * 2;
const deg = (v: number) => `${Math.round(v)}°`;

function dashed(ctx: CanvasRenderingContext2D, on = true) {
  ctx.setLineDash(on ? [5, 5] : []);
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, ring?: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
  if (ring) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = ring;
    ctx.stroke();
  }
}

function radLabel(k: number) {
  // k = multiple of pi/2
  return ['0', 'π/2', 'π', '3π/2', '2π'][k] ?? '';
}

/* ------------------------------------------------------------------ */

const unitCircle: AnimationDef = {
  id: 'unit-circle',
  title: 'Unit circle & trig graphs',
  subject: 'Maths',
  description: 'See sin θ and cos θ come from a point turning round the unit circle.',
  width: 660,
  height: 320,
  params: [{ key: 'theta', label: 'Angle θ', min: 0, max: 360, step: 1, value: 40, format: deg }],
  playable: true,
  driveParam: { key: 'theta', perSecond: 40, wrap: true },
  draw(ctx, w, h, _t, p, th) {
    const th0 = (p.theta * Math.PI) / 180;
    const R = 105;
    const cx = 150;
    const cy = h / 2 + 4;
    const c = Math.cos(th0);
    const s = Math.sin(th0);
    // circle axes
    ctx.strokeStyle = th.ink;
    ctx.fillStyle = th.ink;
    ctx.lineWidth = 1.4;
    arrow(ctx, cx - R - 22, cy, cx + R + 26, cy, 7);
    arrow(ctx, cx, cy + R + 22, cx, cy - R - 26, 7);
    ctx.strokeStyle = th.muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.stroke();
    label(ctx, '1', cx + R + 4, cy + 12, th.muted, { size: 12 });
    label(ctx, 'x', cx + R + 30, cy, th.ink, { italic: true });
    label(ctx, 'y', cx + 8, cy - R - 26, th.ink, { italic: true });
    const px = cx + R * c;
    const py = cy - R * s;
    // angle arc
    ctx.strokeStyle = th.orange;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, -th0, true);
    ctx.stroke();
    label(ctx, 'θ', cx + 34 * Math.cos(th0 / 2), cy - 34 * Math.sin(th0 / 2), th.orange, { italic: true, align: 'center' });
    // projections
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = th.blue;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, cy);
    ctx.stroke();
    ctx.strokeStyle = th.red;
    ctx.beginPath();
    ctx.moveTo(px, cy);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.stroke();
    dot(ctx, px, py, 6, th.paper, th.ink);
    label(ctx, `(${fmt(c)}, ${fmt(s)})`, px + (c >= 0 ? 10 : -10), py - 14, th.ink, { align: c >= 0 ? 'left' : 'right', size: 12.5 });

    // graphs
    const f = new Frame(330, cy - 95, w - 360, 190, 0, TAU, -1.25, 1.25);
    f.axes(ctx, th, {
      xTicks: [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2, TAU],
      xLabels: [0, 1, 2, 3, 4].map(radLabel).map((l, i) => (i ? l : '')),
      yTicks: [-1, 1],
      yLabels: ['−1', '1'],
      grid: true,
      xName: 'θ',
    });
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = th.red;
    f.curve(ctx, Math.sin);
    ctx.strokeStyle = th.blue;
    f.curve(ctx, Math.cos);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = th.red;
    f.curve(ctx, Math.sin, 0, th0, Math.max(2, Math.round(th0 * 40)));
    ctx.strokeStyle = th.blue;
    f.curve(ctx, Math.cos, 0, th0, Math.max(2, Math.round(th0 * 40)));
    // link line from circle point to sine graph
    ctx.strokeStyle = th.red;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.2;
    dashed(ctx);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(f.X(th0), f.Y(s));
    ctx.stroke();
    dashed(ctx, false);
    ctx.globalAlpha = 1;
    dot(ctx, f.X(th0), f.Y(s), 5, th.red);
    dot(ctx, f.X(th0), f.Y(c), 5, th.blue);
    label(ctx, `sin θ = ${fmt(s)}`, 330, 22, th.red, { bold: true, size: 13.5 });
    label(ctx, `cos θ = ${fmt(c)}`, 470, 22, th.blue, { bold: true, size: 13.5 });
    label(ctx, `θ = ${Math.round(p.theta)}° = ${fmt(th0)} rad`, 20, 22, th.ink, { bold: true, size: 13.5 });
  },
};

/* ------------------------------------------------------------------ */

const argand: AnimationDef = {
  id: 'argand',
  title: 'Complex numbers on an Argand diagram',
  subject: 'Further Maths',
  description: 'Add and multiply complex numbers and watch the moduli and arguments.',
  width: 600,
  height: 420,
  params: [
    { key: 'r1', label: '|z|', min: 0.2, max: 3, step: 0.05, value: 1.6, format: (v) => fmt(v) },
    { key: 'a1', label: 'arg z', min: -180, max: 180, step: 1, value: 25, format: deg },
    { key: 'r2', label: '|w|', min: 0.2, max: 3, step: 0.05, value: 1.3, format: (v) => fmt(v) },
    { key: 'a2', label: 'arg w', min: -180, max: 180, step: 1, value: 70, format: deg },
    { key: 'mode', label: 'Show', min: 0, max: 2, step: 1, value: 1, format: (v) => ['z + w', 'z × w', 'z*'][v] },
  ],
  draw(ctx, w, h, _t, p, th) {
    const size = h - 30;
    const f = new Frame(15, 15, size, size, -4, 4, -4, 4);
    f.axes(ctx, th, { xTicks: [-3, -2, -1, 1, 2, 3], yTicks: [-3, -2, -1, 1, 2, 3], xLabels: ['−3', '−2', '−1', '1', '2', '3'], yLabels: ['−3i', '−2i', '−i', 'i', '2i', '3i'], grid: true, xName: 'Re', yName: 'Im' });
    ctx.strokeStyle = th.muted;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    dashed(ctx);
    ctx.beginPath();
    ctx.arc(f.X(0), f.Y(0), f.sx, 0, TAU);
    ctx.stroke();
    dashed(ctx, false);
    ctx.globalAlpha = 1;
    const a1 = (p.a1 * Math.PI) / 180;
    const a2 = (p.a2 * Math.PI) / 180;
    const z = { x: p.r1 * Math.cos(a1), y: p.r1 * Math.sin(a1) };
    const wv = { x: p.r2 * Math.cos(a2), y: p.r2 * Math.sin(a2) };
    const mode = Math.round(p.mode);
    let res = { x: 0, y: 0 };
    let resName = '';
    if (mode === 0) {
      res = { x: z.x + wv.x, y: z.y + wv.y };
      resName = 'z + w';
      // parallelogram
      ctx.strokeStyle = th.muted;
      ctx.lineWidth = 1.3;
      dashed(ctx);
      ctx.beginPath();
      ctx.moveTo(f.X(z.x), f.Y(z.y));
      ctx.lineTo(f.X(res.x), f.Y(res.y));
      ctx.lineTo(f.X(wv.x), f.Y(wv.y));
      ctx.stroke();
      dashed(ctx, false);
    } else if (mode === 1) {
      res = { x: z.x * wv.x - z.y * wv.y, y: z.x * wv.y + z.y * wv.x };
      resName = 'zw';
      // argument arcs
      const arc = (from: number, to: number, r: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(f.X(0), f.Y(0), r, -from, -to, to > from);
        ctx.stroke();
      };
      arc(0, a1, 30, th.blue);
      arc(0, a2, 42, th.red);
      arc(0, Math.atan2(res.y, res.x), 54, th.green);
    } else {
      res = { x: z.x, y: -z.y };
      resName = 'z*';
      ctx.strokeStyle = th.muted;
      dashed(ctx);
      ctx.beginPath();
      ctx.moveTo(f.X(z.x), f.Y(z.y));
      ctx.lineTo(f.X(res.x), f.Y(res.y));
      ctx.stroke();
      dashed(ctx, false);
    }
    const vec = (v: { x: number; y: number }, color: string, name: string, width = 3) => {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      const X = Math.max(f.x - 30, Math.min(f.x + f.w + 30, f.X(v.x)));
      const Y = Math.max(f.y - 30, Math.min(f.y + f.h + 30, f.Y(v.y)));
      arrow(ctx, f.X(0), f.Y(0), X, Y, 11);
      label(ctx, name, X + (v.x >= 0 ? 8 : -8), Y - 10, color, { italic: true, align: v.x >= 0 ? 'left' : 'right', size: 16 });
    };
    if (mode !== 2) vec(wv, th.red, 'w');
    vec(z, th.blue, 'z');
    vec(res, th.green, resName, 3.5);

    // info panel
    const ix = size + 40;
    const cstr = (v: { x: number; y: number }) => `${fmt(v.x)} ${v.y < 0 ? '−' : '+'} ${fmt(Math.abs(v.y))}i`;
    const modArg = (v: { x: number; y: number }) => `|·| = ${fmt(Math.hypot(v.x, v.y))}, arg = ${Math.round((Math.atan2(v.y, v.x) * 180) / Math.PI)}°`;
    let y = 40;
    const block = (name: string, v: { x: number; y: number }, color: string) => {
      label(ctx, name, ix, y, color, { bold: true, size: 15 });
      label(ctx, cstr(v), ix, y + 20, th.ink, { size: 13 });
      label(ctx, modArg(v), ix, y + 38, th.muted, { size: 12 });
      y += 72;
    };
    block('z', z, th.blue);
    if (mode !== 2) block('w', wv, th.red);
    block(resName, res, th.green);
    if (mode === 1) {
      label(ctx, 'Moduli multiply,', ix, y + 4, th.ink, { size: 12.5 });
      label(ctx, 'arguments add.', ix, y + 22, th.ink, { size: 12.5 });
    } else if (mode === 0) {
      label(ctx, 'Add like vectors:', ix, y + 4, th.ink, { size: 12.5 });
      label(ctx, 'tip to tail.', ix, y + 22, th.ink, { size: 12.5 });
    } else {
      label(ctx, 'Conjugate: reflect', ix, y + 4, th.ink, { size: 12.5 });
      label(ctx, 'in the real axis.', ix, y + 22, th.ink, { size: 12.5 });
    }
    void w;
  },
};

/* ------------------------------------------------------------------ */

const shm: AnimationDef = {
  id: 'shm',
  title: 'Simple harmonic motion',
  subject: 'Physics',
  description: 'A mass on a spring with its displacement–time graph. Try adding damping.',
  width: 640,
  height: 330,
  params: [
    { key: 'A', label: 'Amplitude A (m)', min: 0.1, max: 1, step: 0.05, value: 0.8, format: (v) => fmt(v) + ' m' },
    { key: 'f', label: 'Frequency f (Hz)', min: 0.1, max: 1.5, step: 0.05, value: 0.5, format: (v) => fmt(v) + ' Hz' },
    { key: 'gamma', label: 'Damping γ (s⁻¹)', min: 0, max: 0.8, step: 0.02, value: 0, format: (v) => fmt(v) },
  ],
  playable: true,
  autoplay: true,
  draw(ctx, w, h, t, p, th) {
    const T = 10;
    const tt = t % T;
    const omega = TAU * p.f;
    const x = (time: number) => p.A * Math.exp(-p.gamma * time) * Math.cos(omega * time);
    const v = (time: number) => {
      const e = Math.exp(-p.gamma * time);
      return p.A * e * (-p.gamma * Math.cos(omega * time) - omega * Math.sin(omega * time));
    };
    // spring + mass (vertical)
    const top = 34;
    const eqY = 160;
    const scale = 95;
    const sx = 90;
    const my = eqY + x(tt) * scale;
    ctx.fillStyle = th.muted;
    ctx.fillRect(sx - 40, top - 8, 80, 6);
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const coils = 12;
    const springEnd = my - 24;
    ctx.moveTo(sx, top - 2);
    ctx.lineTo(sx, top + 8);
    for (let i = 0; i <= coils; i++) {
      const yy = top + 8 + ((springEnd - top - 16) * i) / coils;
      ctx.lineTo(sx + (i % 2 ? 14 : -14) * (i === 0 || i === coils ? 0 : 1), yy);
    }
    ctx.lineTo(sx, springEnd);
    ctx.stroke();
    ctx.fillStyle = th.blue;
    ctx.beginPath();
    ctx.roundRect(sx - 26, my - 24, 52, 48, 8);
    ctx.fill();
    label(ctx, 'm', sx, my, '#fff', { italic: true, align: 'center', size: 16 });
    // equilibrium line
    ctx.strokeStyle = th.muted;
    ctx.lineWidth = 1;
    dashed(ctx);
    ctx.beginPath();
    ctx.moveTo(sx - 60, eqY);
    ctx.lineTo(sx + 60, eqY);
    ctx.stroke();
    dashed(ctx, false);
    label(ctx, 'equilibrium', sx + 62, eqY, th.muted, { size: 11.5 });
    // velocity arrow
    const vv = v(tt);
    if (Math.abs(vv) > 0.02) {
      ctx.strokeStyle = th.green;
      ctx.fillStyle = th.green;
      ctx.lineWidth = 2.5;
      arrow(ctx, sx + 40, my, sx + 40, my + vv * 40, 8);
      label(ctx, 'v', sx + 48, my + vv * 20, th.green, { italic: true });
    }

    // x-t graph
    const f = new Frame(220, 60, w - 250, 200, 0, T, -1.1, 1.1);
    f.axes(ctx, th, { xTicks: [2, 4, 6, 8, 10], xLabels: ['2', '4', '6', '8', '10'], yTicks: [-1, 1], yLabels: ['−1', '1'], grid: true, xName: 't (s)', yName: 'x (m)' });
    ctx.strokeStyle = th.blue;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1.5;
    f.curve(ctx, x, 0, T, 400);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    f.curve(ctx, x, 0, tt, Math.max(2, Math.round(tt * 40)));
    if (p.gamma > 0) {
      ctx.strokeStyle = th.orange;
      ctx.lineWidth = 1.2;
      dashed(ctx);
      f.curve(ctx, (s) => p.A * Math.exp(-p.gamma * s), 0, T);
      f.curve(ctx, (s) => -p.A * Math.exp(-p.gamma * s), 0, T);
      dashed(ctx, false);
    }
    dot(ctx, f.X(tt), f.Y(x(tt)), 5.5, th.blue);
    ctx.strokeStyle = th.blue;
    ctx.globalAlpha = 0.4;
    dashed(ctx);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx + 26, my);
    ctx.lineTo(f.X(tt), f.Y(x(tt)));
    ctx.stroke();
    dashed(ctx, false);
    ctx.globalAlpha = 1;
    label(ctx, p.gamma > 0 ? 'x = A e^(−γt) cos(2πft)' : 'x = A cos(2πft)', 220, 24, th.ink, { bold: true, size: 13.5 });
    label(ctx, `T = 1/f = ${fmt(1 / p.f)} s`, 220, h - 22, th.muted, { size: 12.5 });
    label(ctx, `a = −(2πf)²x`, 380, h - 22, th.muted, { size: 12.5 });
    label(ctx, `t = ${fmt(tt, 1)} s`, w - 30, 24, th.muted, { size: 12.5, align: 'right' });
  },
};

/* ------------------------------------------------------------------ */

const fields: AnimationDef = {
  id: 'fields',
  title: 'Electric & gravitational field lines',
  subject: 'Physics',
  description: 'Two point charges (or masses). Field lines from the inverse-square law.',
  width: 600,
  height: 400,
  params: [
    { key: 'q1', label: 'Left charge / mass', min: -3, max: 3, step: 1, value: 2, format: (v) => (v > 0 ? '+' : '') + v },
    { key: 'q2', label: 'Right charge / mass', min: -3, max: 3, step: 1, value: -2, format: (v) => (v > 0 ? '+' : '') + v },
    { key: 'd', label: 'Separation', min: 1, max: 6, step: 0.1, value: 3.2, format: (v) => fmt(v, 1) },
    { key: 'grav', label: 'Field type', min: 0, max: 1, step: 1, value: 0, format: (v) => (v ? 'Gravitational' : 'Electric') },
  ],
  draw(ctx, w, h, _t, p, th) {
    const grav = p.grav >= 0.5;
    const scale = 50; // px per unit
    const cx = w / 2;
    const cy = h / 2;
    const charges = [
      { x: -p.d / 2, q: grav ? Math.abs(p.q1) : p.q1 },
      { x: p.d / 2, q: grav ? Math.abs(p.q2) : p.q2 },
    ].filter((c) => c.q !== 0);
    const field = (x: number, y: number) => {
      let ex = 0;
      let ey = 0;
      for (const c of charges) {
        const dx = x - c.x;
        const dy = y;
        const r2 = dx * dx + dy * dy;
        const r3 = Math.pow(r2, 1.5) || 1e-9;
        // gravity always attracts: field points towards the mass
        const k = grav ? -c.q : c.q;
        ex += (k * dx) / r3;
        ey += (k * dy) / r3;
      }
      return { ex, ey };
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    const toPx = (x: number, y: number) => ({ X: cx + x * scale, Y: cy - y * scale });
    const lineColor = grav ? th.purple : th.blue;

    // Seeds: around sources (positive charges); for gravity, start far away and flow in.
    type Seed = { x: number; y: number; dir: 1 | -1 };
    const seeds: Seed[] = [];
    const positives = charges.filter((c) => c.q > 0 && !grav);
    if (grav) {
      for (const c of charges) {
        const n = 6 + 3 * c.q;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + 0.1;
          seeds.push({ x: c.x + Math.cos(a) * 0.12, y: Math.sin(a) * 0.12, dir: -1 });
        }
      }
    } else if (positives.length) {
      for (const c of positives) {
        const n = 6 * c.q;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + 0.05;
          seeds.push({ x: c.x + Math.cos(a) * 0.12, y: Math.sin(a) * 0.12, dir: 1 });
        }
      }
    } else {
      for (const c of charges) {
        const n = 6 * Math.abs(c.q);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + 0.05;
          seeds.push({ x: c.x + Math.cos(a) * 0.12, y: Math.sin(a) * 0.12, dir: -1 });
        }
      }
    }
    ctx.strokeStyle = lineColor;
    ctx.fillStyle = lineColor;
    ctx.lineWidth = 1.6;
    const ds = 0.04;
    for (const s of seeds) {
      let x = s.x;
      let y = s.y;
      const pts: { X: number; Y: number }[] = [toPx(x, y)];
      for (let i = 0; i < 700; i++) {
        let { ex, ey } = field(x, y);
        let m = Math.hypot(ex, ey) || 1;
        // midpoint (RK2) step along the unit field direction
        const mx = x + ((s.dir * ex) / m) * ds * 0.5;
        const my = y + ((s.dir * ey) / m) * ds * 0.5;
        ({ ex, ey } = field(mx, my));
        m = Math.hypot(ex, ey) || 1;
        x += ((s.dir * ex) / m) * ds;
        y += ((s.dir * ey) / m) * ds;
        const P = toPx(x, y);
        pts.push(P);
        if (P.X < -20 || P.X > w + 20 || P.Y < -20 || P.Y > h + 20) break;
        if (charges.some((c) => Math.hypot(x - c.x, y) < 0.1)) break;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].X, pts[0].Y);
      for (const P of pts) ctx.lineTo(P.X, P.Y);
      ctx.stroke();
      // arrow head part way along, pointing along the field
      const k = Math.min(pts.length - 2, Math.round(pts.length * 0.35));
      if (k > 2) {
        const a = pts[k];
        const b = pts[k + 1];
        const [fx, fy, tx, ty] = s.dir === 1 ? [a.X, a.Y, b.X, b.Y] : [b.X, b.Y, a.X, a.Y];
        arrow(ctx, fx - (tx - fx) * 4, fy - (ty - fy) * 4, tx, ty, 8);
      }
    }
    // charges / masses
    for (const c of charges) {
      const P = toPx(c.x, 0);
      const r = 10 + Math.abs(c.q) * 3;
      ctx.beginPath();
      ctx.arc(P.X, P.Y, r, 0, TAU);
      ctx.fillStyle = grav ? th.purple : c.q > 0 ? th.red : th.blue;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = th.paper;
      ctx.stroke();
      label(ctx, grav ? 'M' : c.q > 0 ? '+' : '−', P.X, P.Y + 1, '#fff', { align: 'center', bold: true, size: 15 });
    }
    ctx.restore();
    label(ctx, grav ? 'g = GM / r²  (always attractive)' : 'E = kQ / r²  (from + to −)', 14, 18, th.ink, { bold: true, size: 13 });
  },
};

/* ------------------------------------------------------------------ */

const projectile: AnimationDef = {
  id: 'projectile',
  title: 'Projectile motion',
  subject: 'Physics',
  description: 'Launch speed and angle; velocity components; range and maximum height.',
  width: 640,
  height: 340,
  params: [
    { key: 'u', label: 'Speed u (m/s)', min: 5, max: 30, step: 0.5, value: 18, format: (v) => fmt(v, 1) + ' m/s' },
    { key: 'angle', label: 'Angle θ', min: 5, max: 85, step: 1, value: 50, format: deg },
    { key: 'g', label: 'Gravity g (m/s²)', min: 1.6, max: 20, step: 0.1, value: 9.8, format: (v) => fmt(v, 1) },
  ],
  playable: true,
  autoplay: true,
  draw(ctx, w, h, t, p, th) {
    const a = (p.angle * Math.PI) / 180;
    const ux = p.u * Math.cos(a);
    const uy = p.u * Math.sin(a);
    const T = (2 * uy) / p.g;
    const R = ux * T;
    const H = (uy * uy) / (2 * p.g);
    const tt = t % (T + 1.2);
    const tc = Math.min(tt, T);
    // fit view (keep 1:1 aspect)
    const span = Math.max(R * 1.08, (H * 1.25 * (w - 60)) / (h - 80), 10);
    const f = new Frame(40, 40, w - 70, h - 90, 0, span, 0, (span * (h - 90)) / (w - 70));
    const niceTick = (v: number) => {
      const m = Math.pow(10, Math.floor(Math.log10(v / 5)));
      const n = v / 5 / m;
      return (n < 2 ? 1 : n < 5 ? 2 : 5) * m;
    };
    const step = niceTick(span);
    const ticks: number[] = [];
    for (let v = step; v < span; v += step) ticks.push(v);
    const yt: number[] = [];
    for (let v = step; v < f.yMax; v += step) yt.push(v);
    f.axes(ctx, th, { xTicks: ticks, xLabels: ticks.map((v) => String(Math.round(v * 10) / 10)), yTicks: yt, yLabels: yt.map((v) => String(Math.round(v * 10) / 10)), grid: true, xName: 'x (m)', yName: 'y (m)' });
    const X = (time: number) => ux * time;
    const Y = (time: number) => uy * time - 0.5 * p.g * time * time;
    ctx.strokeStyle = th.muted;
    ctx.lineWidth = 1.4;
    dashed(ctx);
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const s = (T * i) / 100;
      i ? ctx.lineTo(f.X(X(s)), f.Y(Y(s))) : ctx.moveTo(f.X(X(s)), f.Y(Y(s)));
    }
    ctx.stroke();
    dashed(ctx, false);
    ctx.strokeStyle = th.blue;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const s = (tc * i) / 80;
      i ? ctx.lineTo(f.X(X(s)), f.Y(Y(s))) : ctx.moveTo(f.X(X(s)), f.Y(Y(s)));
    }
    ctx.stroke();
    const bx = f.X(X(tc));
    const by = f.Y(Y(tc));
    // velocity components
    const vy = uy - p.g * tc;
    const vs = 2.4;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = th.green;
    ctx.fillStyle = th.green;
    arrow(ctx, bx, by, bx + ux * vs, by, 8);
    ctx.strokeStyle = th.red;
    ctx.fillStyle = th.red;
    if (Math.abs(vy) > 0.3) arrow(ctx, bx, by, bx, by - vy * vs, 8);
    ctx.strokeStyle = th.ink;
    ctx.fillStyle = th.ink;
    arrow(ctx, bx, by, bx + ux * vs, by - vy * vs, 9);
    dot(ctx, bx, by, 7, th.orange, th.paper);
    label(ctx, `Range = u² sin 2θ / g = ${fmt(R, 1)} m`, 40, 16, th.ink, { bold: true, size: 13 });
    label(ctx, `Max height = ${fmt(H, 1)} m`, 330, 16, th.ink, { bold: true, size: 13 });
    label(ctx, `Flight time = ${fmt(T, 2)} s`, 490, 16, th.ink, { bold: true, size: 13 });
    label(ctx, 'horizontal velocity stays constant', 40, h - 14, th.green, { size: 12 });
    label(ctx, 'vertical velocity changes at rate g', 300, h - 14, th.red, { size: 12 });
  },
};

/* ------------------------------------------------------------------ */

const FUNCS: { name: string; f: (x: number) => number; d: (x: number) => number; range: [number, number, number, number] }[] = [
  { name: 'y = x²', f: (x) => x * x, d: (x) => 2 * x, range: [-3, 3, -1.5, 9] },
  { name: 'y = x³ − 3x', f: (x) => x ** 3 - 3 * x, d: (x) => 3 * x * x - 3, range: [-3, 3, -5, 5] },
  { name: 'y = sin x', f: Math.sin, d: Math.cos, range: [-1, 7, -1.6, 1.6] },
  { name: 'y = eˣ', f: Math.exp, d: Math.exp, range: [-3, 2.4, -1, 9] },
  { name: 'y = ln x', f: Math.log, d: (x) => 1 / x, range: [-0.5, 6, -3, 2.5] },
];

const tangent: AnimationDef = {
  id: 'tangent',
  title: 'Differentiation from first principles',
  subject: 'Maths',
  description: 'A chord PQ turns into the tangent as h shrinks to zero.',
  width: 620,
  height: 400,
  params: [
    { key: 'fn', label: 'Curve', min: 0, max: 4, step: 1, value: 0, format: (v) => FUNCS[v].name },
    { key: 'a', label: 'Point x = a', min: -2.5, max: 5, step: 0.05, value: 1, format: (v) => fmt(v) },
    { key: 'h', label: 'Gap h', min: 0, max: 2, step: 0.01, value: 1, format: (v) => fmt(v) },
  ],
  draw(ctx, w, h, _t, p, th) {
    const F = FUNCS[Math.round(p.fn)];
    const [x0, x1, y0, y1] = F.range;
    const f = new Frame(40, 50, w - 80, h - 90, x0, x1, y0, y1);
    const ticks = (lo: number, hi: number) => {
      const out: number[] = [];
      for (let v = Math.ceil(lo); v <= Math.floor(hi); v++) if (v) out.push(v);
      return out;
    };
    const xt = ticks(x0, x1);
    const yt = ticks(y0, y1).filter((v) => (y1 - y0 > 8 ? v % 2 === 0 : true));
    f.axes(ctx, th, { xTicks: xt, xLabels: xt.map(String), yTicks: yt, yLabels: yt.map(String), grid: true, xName: 'x', yName: 'y' });
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 2.6;
    f.curve(ctx, F.f, F.name.includes('ln') ? 0.001 : x0, x1, 400);
    let a = p.a;
    if (F.name.includes('ln')) a = Math.max(0.15, a);
    const ya = F.f(a);
    const m = F.d(a);
    // tangent
    ctx.strokeStyle = th.green;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(f.X(x0), f.Y(ya + m * (x0 - a)));
    ctx.lineTo(f.X(x1), f.Y(ya + m * (x1 - a)));
    ctx.stroke();
    // chord
    if (p.h > 0.001) {
      const b = a + p.h;
      const yb = F.f(b);
      const mc = (yb - ya) / p.h;
      ctx.strokeStyle = th.red;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(f.X(x0), f.Y(ya + mc * (x0 - a)));
      ctx.lineTo(f.X(x1), f.Y(ya + mc * (x1 - a)));
      ctx.stroke();
      ctx.strokeStyle = th.muted;
      ctx.lineWidth = 1.2;
      dashed(ctx);
      ctx.beginPath();
      ctx.moveTo(f.X(a), f.Y(ya));
      ctx.lineTo(f.X(b), f.Y(ya));
      ctx.lineTo(f.X(b), f.Y(yb));
      ctx.stroke();
      dashed(ctx, false);
      dot(ctx, f.X(b), f.Y(yb), 5.5, th.red);
      label(ctx, 'Q', f.X(b) + 8, f.Y(yb) - 10, th.red, { bold: true });
      label(ctx, 'h', (f.X(a) + f.X(b)) / 2, f.Y(ya) + 12, th.muted, { italic: true, align: 'center' });
    }
    dot(ctx, f.X(a), f.Y(ya), 5.5, th.blue);
    label(ctx, 'P', f.X(a) - 10, f.Y(ya) - 12, th.blue, { bold: true, align: 'right' });
    ctx.restore();
    const chord = p.h > 0.001 ? (F.f(a + p.h) - ya) / p.h : m;
    label(ctx, F.name, 40, 18, th.ink, { bold: true, size: 14 });
    label(ctx, `gradient of PQ = ${fmt(chord, 3)}`, 170, 18, th.red, { bold: true, size: 13 });
    label(ctx, `gradient of tangent = ${fmt(m, 3)}`, 390, 18, th.green, { bold: true, size: 13 });
    label(ctx, "f'(a) = lim (h→0) [ f(a + h) − f(a) ] / h", 40, h - 16, th.muted, { size: 12.5 });
  },
};

/* ------------------------------------------------------------------ */

const AREAS: { name: string; f: (x: number) => number; a: number; b: number; exact: number; exactText: string; yMax: number }[] = [
  { name: 'y = x²', f: (x) => x * x, a: 0, b: 2, exact: 8 / 3, exactText: '8/3', yMax: 4.5 },
  { name: 'y = sin x', f: Math.sin, a: 0, b: Math.PI, exact: 2, exactText: '2', yMax: 1.3 },
  { name: 'y = eˣ', f: Math.exp, a: 0, b: 1, exact: Math.E - 1, exactText: 'e − 1', yMax: 3 },
  { name: 'y = 1/x', f: (x) => 1 / x, a: 1, b: 3, exact: Math.log(3), exactText: 'ln 3', yMax: 1.2 },
];

const riemann: AnimationDef = {
  id: 'riemann',
  title: 'Area under a curve',
  subject: 'Maths',
  description: 'Rectangles and the trapezium rule approach the exact integral.',
  width: 620,
  height: 380,
  params: [
    { key: 'fn', label: 'Curve', min: 0, max: 3, step: 1, value: 0, format: (v) => AREAS[v].name },
    { key: 'n', label: 'Strips n', min: 1, max: 40, step: 1, value: 6, format: (v) => String(v) },
    { key: 'method', label: 'Method', min: 0, max: 3, step: 1, value: 3, format: (v) => ['Left', 'Right', 'Midpoint', 'Trapezium'][v] },
  ],
  draw(ctx, w, h, _t, p, th) {
    const A = AREAS[Math.round(p.fn)];
    const n = Math.round(p.n);
    const method = Math.round(p.method);
    const pad = (A.b - A.a) * 0.15;
    const f = new Frame(40, 50, w - 80, h - 100, A.a - pad, A.b + pad, -A.yMax * 0.08, A.yMax);
    const xt = [A.a, A.b];
    f.axes(ctx, th, { xTicks: xt, xLabels: xt.map((v) => (Math.abs(v - Math.PI) < 1e-9 ? 'π' : String(Math.round(v * 100) / 100))), grid: false, xName: 'x', yName: 'y' });
    const dx = (A.b - A.a) / n;
    let sum = 0;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const xl = A.a + i * dx;
      const xr = xl + dx;
      ctx.beginPath();
      if (method === 3) {
        const yl = A.f(xl);
        const yr = A.f(xr);
        sum += ((yl + yr) / 2) * dx;
        ctx.moveTo(f.X(xl), f.Y(0));
        ctx.lineTo(f.X(xl), f.Y(yl));
        ctx.lineTo(f.X(xr), f.Y(yr));
        ctx.lineTo(f.X(xr), f.Y(0));
      } else {
        const xs = method === 0 ? xl : method === 1 ? xr : (xl + xr) / 2;
        const y = A.f(xs);
        sum += y * dx;
        ctx.rect(f.X(xl), f.Y(y), f.X(xr) - f.X(xl), f.Y(0) - f.Y(y));
      }
      ctx.closePath();
      ctx.fillStyle = th.dark ? 'rgba(96, 165, 250, 0.22)' : 'rgba(47, 111, 214, 0.16)';
      ctx.fill();
      ctx.strokeStyle = th.blue;
      ctx.stroke();
    }
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 2.6;
    f.curve(ctx, A.f, Math.max(f.xMin, A.name.includes('1/x') ? 0.3 : f.xMin), f.xMax, 300);
    const err = sum - A.exact;
    label(ctx, `${A.name} from ${A.a} to ${Math.abs(A.b - Math.PI) < 1e-9 ? 'π' : A.b}`, 40, 18, th.ink, { bold: true, size: 14 });
    label(ctx, `Estimate = ${fmt(sum, 4)}`, 40, h - 22, th.blue, { bold: true, size: 13.5 });
    label(ctx, `Exact = ${A.exactText} = ${fmt(A.exact, 4)}`, 230, h - 22, th.green, { bold: true, size: 13.5 });
    label(ctx, `Error = ${fmt(err, 4)}`, 450, h - 22, th.red, { bold: true, size: 13.5 });
  },
};

export const ANIMATIONS: AnimationDef[] = [unitCircle, transforms, argand, tangent, riemann, newton, maclaurin, normal, binomial, shm, projectile, fields, protractor, ruler, timer];

export function getAnimation(id: string): AnimationDef | undefined {
  // brains are pluggable, so don't trust the type: a missing name finds nothing
  const key = String(id ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!key) return undefined;
  return ANIMATIONS.find((a) => a.id.replace(/-/g, '') === key || a.id === id) ??
    ANIMATIONS.find((a) => a.title.toLowerCase().replace(/[^a-z]/g, '').includes(key));
}

export function themeFor(paper: 'light' | 'dark'): AnimTheme {
  const dark = paper === 'dark';
  return {
    ink: dark ? '#e8ebf0' : '#1d2433',
    muted: dark ? '#9aa3b4' : '#6b7385',
    grid: dark ? 'rgba(200, 215, 235, 0.1)' : 'rgba(60, 80, 110, 0.1)',
    paper: dark ? '#1a1e25' : '#fdfcf9',
    blue: dark ? '#60a5fa' : '#2f6fd6',
    red: dark ? '#f87171' : '#d6453d',
    green: dark ? '#4ade80' : '#2f9a5a',
    orange: dark ? '#fbbf24' : '#e07b28',
    purple: dark ? '#c4b5fd' : '#7c4dd6',
    dark,
  };
}
