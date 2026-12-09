import { texToPlain } from '../math/plain';
import type { Lesson } from './lesson';

/**
 * The lesson's conversation laid out as A4 pages (canvases) for the PDF notes.
 * Inline maths becomes readable text; $$display$$ maths is typeset with MathJax.
 */

export const A4 = { w: 794, h: 1123 }; // CSS pixels at 96 dpi
const SCALE = 2;
const M = 64; // margin
const FONT = 'Inter Variable, Inter, system-ui, sans-serif';

export type Block = { kind: 'text'; text: string } | { kind: 'math'; tex: string };

/** Split a message into text and display-maths blocks; inline $…$ becomes plain text. */
export function messageBlocks(text: string): Block[] {
  const out: Block[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    pushText(out, text.slice(last, m.index));
    out.push({ kind: 'math', tex: (m[1] ?? m[2]).trim() });
    last = m.index! + m[0].length;
  }
  pushText(out, text.slice(last));
  return out;
}

function pushText(out: Block[], raw: string) {
  const t = raw
    .replace(/\$((?:\\\$|[^$])+?)\$/g, (_, tex: string) => texToPlain(tex))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex: string) => texToPlain(tex))
    .replace(/\*\*/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (t) out.push({ kind: 'text', text: t });
}

/** Break text into lines that fit `width` (keeps explicit line breaks). */
export function wrap(text: string, width: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && measure(next) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export async function transcriptPages(L: Lesson): Promise<HTMLCanvasElement[]> {
  const { texToSvg, svgToDataUrl } = await import('../math/tex');
  const pages: HTMLCanvasElement[] = [];
  let ctx!: CanvasRenderingContext2D;
  let y = 0;
  const width = A4.w - M * 2;

  const newPage = () => {
    const c = document.createElement('canvas');
    c.width = A4.w * SCALE;
    c.height = A4.h * SCALE;
    ctx = c.getContext('2d')!;
    ctx.scale(SCALE, SCALE);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, A4.w, A4.h);
    ctx.textBaseline = 'top';
    pages.push(c);
    y = M;
    // page footer
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = '#8a93a3';
    ctx.textAlign = 'right';
    ctx.fillText(`${L.title} · notes page ${pages.length}`, A4.w - M, A4.h - M / 2 - 6);
    ctx.textAlign = 'left';
  };
  const room = (h: number) => {
    if (y + h > A4.h - M) newPage();
  };
  const text = (s: string, size: number, color: string, weight = 400, indent = 0, lh = 1.5) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    for (const line of wrap(s, width - indent, (t) => ctx.measureText(t).width)) {
      room(size * lh);
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.fillStyle = color;
      ctx.fillText(line, M + indent, y);
      y += size * lh;
    }
  };

  newPage();
  text(L.title, 26, '#111827', 700, 0, 1.3);
  text(new Date(L.createdAt).toLocaleString(), 13, '#6b7280');
  y += 12;
  if (L.summary) {
    text('Summary', 15, '#1f5f57', 700);
    const { texToPlain } = await import('../math/plain');
    text(L.summary.replace(/\$([^$]+)\$/g, (_, t: string) => texToPlain(t)), 13.5, '#1f2937');
    y += 14;
  }
  text('Conversation', 15, '#1f5f57', 700);
  y += 6;

  const when = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  for (const m of L.chat) {
    if (m.role === 'system') continue;
    const tutor = m.role === 'tutor';
    room(40);
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = tutor ? '#b26a12' : '#1f5f57';
    const who = tutor ? 'Tutor' : 'You';
    ctx.fillText(who, M, y);
    ctx.font = `400 11.5px ${FONT}`;
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(when(m.at), M + ctx.measureText(who).width + 32, y + 1);
    y += 20;
    for (const b of messageBlocks(m.text)) {
      if (b.kind === 'text') text(b.text, 13.5, '#1f2937', 400, 0);
      else {
        try {
          const { svg, width: w, height: h } = await texToSvg(b.tex, { fontSize: 22, color: '#111827' });
          const img = await loadImage(svgToDataUrl(svg));
          const k = Math.min(1, (width - 24) / w);
          room(h * k + 12);
          ctx.drawImage(img, M + 24, y + 4, w * k, h * k);
          y += h * k + 12;
        } catch {
          text(b.tex, 13, '#374151', 400, 24);
        }
      }
    }
    y += 12;
  }
  return pages;
}
