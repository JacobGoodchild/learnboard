import type { AnimationDef, AnimTheme } from './types';

/**
 * See-through measuring tools. They sit on the board like any object: drag to move, use the
 * rotation handle to turn them. 1 cm = 50 board units, matching the large squares on graph paper.
 */
export const CM = 50;

function toolColours(th: AnimTheme) {
  return {
    body: th.dark ? 'rgba(96, 165, 250, 0.16)' : 'rgba(47, 111, 214, 0.1)',
    edge: th.dark ? 'rgba(147, 197, 253, 0.85)' : 'rgba(30, 80, 170, 0.75)',
    tick: th.dark ? 'rgba(220, 230, 245, 0.9)' : 'rgba(25, 35, 60, 0.85)',
  };
}

export const protractor: AnimationDef = {
  id: 'protractor',
  title: 'Protractor',
  subject: 'Tools',
  description: 'A see-through protractor. Drag it into place and rotate it with the handle.',
  width: 420,
  height: 226,
  tool: true,
  params: [],
  draw(ctx, w, _h, _t, _p, th) {
    const c = toolColours(th);
    const cx = w / 2;
    const cy = 210;
    const R = 200;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - R - 6, cy + 8);
    ctx.lineTo(cx - R - 6, cy);
    ctx.arc(cx, cy, R + 6, Math.PI, 0);
    ctx.lineTo(cx + R + 6, cy + 8);
    ctx.closePath();
    ctx.fillStyle = c.body;
    ctx.fill();
    ctx.strokeStyle = c.edge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // ticks
    ctx.strokeStyle = c.tick;
    for (let d = 0; d <= 180; d++) {
      const a = Math.PI - (d * Math.PI) / 180;
      const len = d % 10 === 0 ? 18 : d % 5 === 0 ? 12 : 6;
      ctx.lineWidth = d % 10 === 0 ? 1.3 : 0.8;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(cx + cos * R, cy - sin * R);
      ctx.lineTo(cx + cos * (R - len), cy - sin * (R - len));
      ctx.stroke();
    }
    // two scales of labels, like a real protractor
    ctx.fillStyle = c.tick;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let d = 0; d <= 180; d += 10) {
      const a = Math.PI - (d * Math.PI) / 180;
      ctx.font = '600 11px Inter Variable, Inter, system-ui, sans-serif';
      ctx.fillText(String(d), cx + Math.cos(a) * (R - 30), cy - Math.sin(a) * (R - 30));
      ctx.font = '10px Inter Variable, Inter, system-ui, sans-serif';
      ctx.globalAlpha = 0.7;
      ctx.fillText(String(180 - d), cx + Math.cos(a) * (R - 46), cy - Math.sin(a) * (R - 46));
      ctx.globalAlpha = 1;
    }
    // base line and centre mark
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - R, cy);
    ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  },
};

export const ruler: AnimationDef = {
  id: 'ruler',
  title: 'Ruler',
  subject: 'Tools',
  description: 'A see-through 15 cm ruler that matches graph paper (1 cm = one large square).',
  width: 15 * CM + 40,
  height: 80,
  tool: true,
  params: [],
  draw(ctx, w, h, _t, _p, th) {
    const c = toolColours(th);
    const x0 = 20;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(1, 1, w - 2, h - 2, 6);
    ctx.fillStyle = c.body;
    ctx.fill();
    ctx.strokeStyle = c.edge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = c.tick;
    ctx.fillStyle = c.tick;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '600 12px Inter Variable, Inter, system-ui, sans-serif';
    for (let mm = 0; mm <= 150; mm++) {
      const x = x0 + (mm * CM) / 10;
      const len = mm % 10 === 0 ? 22 : mm % 5 === 0 ? 15 : 9;
      ctx.lineWidth = mm % 10 === 0 ? 1.3 : 0.8;
      ctx.beginPath();
      ctx.moveTo(x, 1);
      ctx.lineTo(x, 1 + len);
      ctx.stroke();
      if (mm % 10 === 0) ctx.fillText(String(mm / 10), x, 27);
    }
    ctx.font = '11px Inter Variable, Inter, system-ui, sans-serif';
    ctx.globalAlpha = 0.6;
    ctx.textAlign = 'right';
    ctx.fillText('cm', w - 10, h - 20);
    ctx.restore();
  },
};
