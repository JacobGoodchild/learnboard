import type { TMat2D } from 'fabric';

export type Paper = 'light' | 'dark';
export type Background = 'plain' | 'squares' | 'dots' | 'graph';

export const PAPER = {
  light: { fill: '#fdfcf9', line: 'rgba(40, 70, 110, 0.11)', major: 'rgba(40, 70, 110, 0.2)', ink: '#1d2433' },
  dark: { fill: '#1a1e25', line: 'rgba(200, 215, 235, 0.08)', major: 'rgba(200, 215, 235, 0.16)', ink: '#eef1f5' },
};

export function inkColorFor(paper: Paper) {
  return PAPER[paper].ink;
}

/** Paint the paper and its pattern for the given viewport transform. */
export function drawPaper(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  v: TMat2D,
  paper: Paper,
  background: Background,
) {
  const p = PAPER[paper];
  ctx.save();
  ctx.fillStyle = p.fill;
  ctx.fillRect(0, 0, width, height);
  if (background === 'plain') {
    ctx.restore();
    return;
  }
  const zoom = v[0];
  const spacing = background === 'graph' ? 10 : 40;
  let step = spacing;
  // When zoomed out a lot, skip lines so the pattern doesn't turn into mush.
  while (step * zoom < (background === 'dots' ? 14 : 9)) step *= background === 'graph' ? 5 : 2;
  const screenStep = step * zoom;
  const ox = ((v[4] % screenStep) + screenStep) % screenStep;
  const oy = ((v[5] % screenStep) + screenStep) % screenStep;
  // index of first line, to find "major" lines on graph paper
  const firstIx = Math.round((ox - v[4]) / screenStep);
  const firstIy = Math.round((oy - v[5]) / screenStep);
  const majorEvery = background === 'graph' ? Math.max(1, Math.round(50 / step)) : 0;

  if (background === 'dots') {
    ctx.fillStyle = paper === 'light' ? 'rgba(40, 70, 110, 0.32)' : 'rgba(200, 215, 235, 0.25)';
    const r = Math.max(0.8, Math.min(1.6, 1.3 * Math.sqrt(zoom)));
    for (let x = ox; x < width; x += screenStep) {
      for (let y = oy; y < height; y += screenStep) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  const drawLines = (major: boolean) => {
    ctx.beginPath();
    let i = firstIx;
    for (let x = ox; x < width; x += screenStep, i++) {
      if (majorEvery && (i % majorEvery === 0) !== major) continue;
      const px = Math.round(x) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    i = firstIy;
    for (let y = oy; y < height; y += screenStep, i++) {
      if (majorEvery && (i % majorEvery === 0) !== major) continue;
      const py = Math.round(y) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();
  };
  ctx.lineWidth = 1;
  if (background === 'graph') {
    ctx.strokeStyle = paper === 'light' ? 'rgba(20, 120, 110, 0.12)' : 'rgba(120, 210, 190, 0.08)';
    drawLines(false);
    ctx.strokeStyle = paper === 'light' ? 'rgba(20, 120, 110, 0.28)' : 'rgba(120, 210, 190, 0.2)';
    drawLines(true);
  } else {
    ctx.strokeStyle = p.line;
    drawLines(false);
  }
  ctx.restore();
}
