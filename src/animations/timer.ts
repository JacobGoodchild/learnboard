import type { AnimationDef } from './types';

/** "m:ss" for a number of seconds (rounded up, so it never shows 0:00 while time is left). */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A countdown for timed practice. Press play to start; it keeps real time even in another tab. */
export const timer: AnimationDef = {
  id: 'timer',
  title: 'Countdown timer',
  subject: 'Tools',
  description: 'Time an exam question. Set the minutes, press play.',
  width: 320,
  height: 150,
  playable: true,
  realTime: true,
  params: [{ key: 'minutes', label: 'Minutes', min: 1, max: 90, step: 1, value: 10, format: (v) => `${v} min` }],
  draw(ctx, w, h, t, p, th) {
    const total = p.minutes * 60;
    const left = total - t;
    const done = left <= 0;
    // the last minute is orange, time up is red and gently pulses
    const colour = done ? th.red : left <= 60 ? th.orange : th.blue;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour;
    if (done) ctx.globalAlpha = 0.65 + 0.35 * Math.cos(t * 4);
    ctx.font = '700 56px Inter, system-ui, sans-serif';
    ctx.fillText(done ? "Time's up" : clock(left), w / 2, h / 2 - 12);
    ctx.globalAlpha = 1;
    // progress bar: how much time is left
    const x = 28;
    const y = h - 34;
    const bw = w - 56;
    ctx.fillStyle = th.grid;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, 8, 4);
    ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(0, bw * Math.max(0, left) / total), 8, 4);
    ctx.fill();
    ctx.fillStyle = th.muted;
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.fillText(t === 0 ? `${p.minutes} minutes: press play to start` : done ? `${p.minutes} minutes are up` : `of ${p.minutes} min`, w / 2, h - 14);
  },
};
