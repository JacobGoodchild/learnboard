import { Point, type FabricObject } from 'fabric';
import type { Board } from '../board/board';
import { InkStroke, MathObject } from '../board/objects';
import { settings } from '../core/settings';
import { toast } from '../ui/overlays';
import { ensureReader, rasterizeStrokes } from './convert';
import { groupIntoLines } from './lines';

/**
 * "Instant maths": when the student stops writing for a moment, the handwriting they just did is
 * read and swapped for typed maths in the same place, the same size and colour. One tap undoes it.
 *
 * It leaves alone anything that doesn't look like a line of writing: drawings, big circles round
 * work, notes scribbled over a graph or a picture.
 */

/** How long the pen must rest before the writing is read. Too short and it grabs half a line. */
const PAUSE_MS = 2000;
/** While the pointer hovers this close to the new writing (board units), they're probably still writing. */
const NEAR = 90;
const MAX_LINE_HEIGHT = 260;

type Box = { left: number; top: number; width: number; height: number };
const box = (o: FabricObject): Box => o.getBoundingRect();
const union = (boxes: Box[]): Box => {
  const l = Math.min(...boxes.map((b) => b.left));
  const t = Math.min(...boxes.map((b) => b.top));
  const r = Math.max(...boxes.map((b) => b.left + b.width));
  const btm = Math.max(...boxes.map((b) => b.top + b.height));
  return { left: l, top: t, width: r - l, height: btm - t };
};
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/** Did the reader just see words, not maths? ("Turning point", read as a long run of letters.) */
export function looksLikeWords(latex: string): boolean {
  const plain = latex.replace(/\\(?:text|mathrm|operatorname)\s*\{([^{}]*)\}/g, ' $1 ').replace(/\\[a-zA-Z]+/g, ' ');
  const letters = (plain.match(/[a-zA-Z]/g) ?? []).length;
  const maths = (plain.match(/[0-9=+\-^/<>()]/g) ?? []).length;
  if (/\\text\s*\{[^{}]{4,}\}/.test(latex)) return true;
  // a word of 5+ letters in a row that isn't a function name
  const word = /[a-zA-Z]{5,}/.test(plain.replace(/\s+/g, ''));
  return letters >= 6 && (maths === 0 || (word && letters > maths * 3));
}

/** Should this group of strokes be read as a line of maths? Pure geometry, so it can be tested. */
export function looksLikeWriting(strokes: Box[], others: Box[]): boolean {
  if (!strokes.length) return false;
  const all = union(strokes);
  if (all.height > MAX_LINE_HEIGHT) return false; // more than one line, or a drawing
  // one big loop or line on its own: a circle round some work, an arrow, an underline
  if (strokes.length === 1 && (all.width > 160 || all.height > 120)) return false;
  // written over a graph, picture or maths: an annotation, not new working
  const area = Math.max(1, all.width * all.height);
  if (others.some((o) => overlap(all, o) / area > 0.3)) return false;
  return true;
}

export function setupAutoMath(board: Board, onConverted?: (latex: string) => void) {
  let pending: InkStroke[] = [];
  let timer = 0;
  let busy = false;
  let last: MathObject | null = null;
  let told = false;
  /** The handwriting each converted line came from, so adding to a line re-reads all of it together. */
  const inkOf = new WeakMap<MathObject, InkStroke[]>();

  /** The line just converted, if this new writing carries it on (same row, just to its right). */
  const continues = (area: Box): MathObject | null => {
    const prev = last && board.canvas.getObjects().includes(last) ? last : null;
    if (!prev) return null;
    const p = box(prev);
    const sameLine = area.top < p.top + p.height * 0.8 && area.top + area.height > p.top + p.height * 0.2;
    // to its right: allowing some overlap (a power tucks in close), but not writing back over it
    const right = area.left + area.width / 2 > p.left + p.width * 0.7 && area.left < p.left + p.width + 140;
    return sameLine && right ? prev : null;
  };

  const schedule = () => {
    clearTimeout(timer);
    if (pending.length && settings.get('autoMath')) timer = window.setTimeout(run, PAUSE_MS);
  };

  let offStrokes = 0;
  board.on('stroke', (s) => {
    if (!settings.get('autoMath')) {
      // a one-time tip once they've written a bit
      if (++offStrokes === 8 && !localStorage.getItem('lb.instantTip')) {
        try { localStorage.setItem('lb.instantTip', '1'); } catch { /* storage blocked: fine */ }
        toast('Tip: Instant maths can turn your handwriting into typed maths when you pause.', {
          ms: 12000,
          action: { label: 'Turn it on', run: () => void api.enable().then(() => board.setStyle({})) },
        });
      }
      return;
    }
    pending.push(s);
    schedule();
  });
  // pen down again: they're still writing
  board.host.addEventListener('pointerdown', () => clearTimeout(timer), true);
  board.host.addEventListener('pointerup', schedule, true);
  // the pointer hovering by the new writing (mouse, trackpad, a pen held just above a tablet): they're
  // about to write the next bit, so wait
  board.host.addEventListener('pointermove', (e) => {
    if (!pending.length || e.buttons || !settings.get('autoMath')) return;
    const pt = board.canvas.getScenePoint(e);
    const a = union(pending.map(box));
    if (pt.x > a.left - NEAR && pt.x < a.left + a.width + NEAR * 2 && pt.y > a.top - NEAR && pt.y < a.top + a.height + NEAR) schedule();
  }, true);

  async function run() {
    if (busy) return schedule();
    const objs = board.canvas.getObjects();
    const strokes = pending.filter((s) => objs.includes(s));
    pending = [];
    if (!strokes.length) return;
    // the line this carries on isn't something it was written over (a power often overlaps it)
    const carryOn = continues(union(strokes.map(box)));
    const others = objs.filter((o) => !(o instanceof InkStroke) && o !== carryOn && o.kind !== 'sticky' && o.kind !== 'text').map(box);
    if (!looksLikeWriting(strokes.map(box), others)) return;
    busy = true;
    // dim the writing a little while it's being read, so it's clear something is happening
    const dim = (on: boolean) => {
      for (const s of strokes) s.set('opacity', on ? 0.5 : 1);
      board.canvas.requestRenderAll();
    };
    dim(true);
    try {
      const reader = await ensureReader(false);
      if (!reader) {
        // switched on before, but the reader isn't on this device any more (cleared, or a new browser)
        settings.set('autoMath', false);
        board.setStyle({});
        toast('Instant maths needs the handwriting reader. Press Instant maths again to get it.', { ms: 7000 });
        return;
      }
      // carrying on a line: read the whole line again, old writing and new together, rather than
      // gluing two separate guesses (half a "2^x" read alone is how "2^* = ⊣" happens)
      const prev = carryOn;
      const whole = prev && inkOf.has(prev) ? [...inkOf.get(prev)!, ...strokes] : strokes;
      let latex = (await reader.recognize(rasterizeStrokes(whole))).trim();
      // the student may have rubbed it out or carried on while it was being read
      if (!latex || !strokes.every((s) => board.canvas.getObjects().includes(s))) return;
      if (looksLikeWords(latex)) return; // they wrote a note in words: keep their handwriting
      if (prev && whole === strokes) latex = `${prev.latex} ${latex}`; // no ink kept for the old part (e.g. after a reload)
      await replace(strokes, latex, prev && board.canvas.getObjects().includes(prev) ? prev : null, whole);
    } catch (e) {
      console.warn('Instant maths could not read that', e);
    } finally {
      dim(false);
      busy = false;
      if (pending.length) schedule();
    }
  }

  /** Swap `strokes` for typed maths. `prev`: the converted line they carry on, which `latex` now covers too. */
  async function replace(strokes: InkStroke[], latex: string, prev: MathObject | null = null, whole: InkStroke[] = strokes) {
    const area = union(strokes.map(box));
    const color = (strokes[0].fill as string) || '#1f2430';
    let left = area.left;
    let top = area.top;
    let height = area.height;
    if (prev) {
      const p = box(prev);
      left = p.left;
      top = Math.min(p.top, area.top);
      height = Math.max(p.height, area.top + area.height - top, p.top + p.height - top);
      board.canvas.remove(prev);
    }
    const obj = await MathObject.create(latex, { color, size: 32 });
    // about as tall as the writing was (fractions are tall, so allow a bit more)
    const k = Math.min(3, Math.max(0.6, (Math.min(height, 140) * 0.9) / Math.max(1, obj.getScaledHeight())));
    obj.scaleX = (obj.scaleX ?? 1) * k;
    obj.scaleY = (obj.scaleY ?? 1) * k;
    (obj as any).author = 'user';
    obj.setPositionByOrigin(new Point(left, top + Math.max(0, (height - obj.getScaledHeight()) / 2)), 'left', 'top');
    obj.setCoords();
    for (const s of strokes) board.canvas.remove(s);
    board.canvas.add(obj);
    board.canvas.requestRenderAll();
    board.commit();
    last = obj;
    inkOf.set(obj, whole);
    onConverted?.(latex);
    // only the first time: after that it would keep covering the pen's colours while you write
    if (!told) {
      told = true;
      toast('Turned your writing into maths. Not right? Press Undo (or Ctrl+Z, or say “undo”) to get your writing back.', {
        ms: 7000,
        action: { label: 'Undo', run: () => void board.undo() },
      });
    }
  }

  /** Turning it on: get the handwriting reader (asks before downloading it, once). */
  const api = {
    async enable(): Promise<boolean> {
      const reader = await ensureReader(true);
      if (!reader) {
        settings.set('autoMath', false);
        return false;
      }
      settings.set('autoMath', true);
      toast('Instant maths is on: write with the pen and pause, and it turns into typed maths.', { ms: 6000 });
      return true;
    },
    /**
     * Turn all the handwriting on this page into typed maths, a line at a time: for writing done
     * before Instant maths was on. Words, drawings and notes on graphs are left as they are.
     */
    async convertAll(): Promise<number> {
      const reader = await ensureReader(true);
      if (!reader) return 0;
      const objs = board.canvas.getObjects();
      const ink = objs.filter((o): o is InkStroke => o instanceof InkStroke && !o.highlighter);
      if (!ink.length) {
        toast('There is no handwriting on this page to convert.');
        return 0;
      }
      const others = objs.filter((o) => !(o instanceof InkStroke) && o.kind !== 'sticky' && o.kind !== 'text').map(box);
      const lines = groupIntoLines(ink, (s) => {
        const b = box(s);
        return { x: b.left, y: b.top, w: b.width, h: b.height };
      });
      const t = toast(`Reading your writing… (0 of ${lines.length})`, { ms: 600000 });
      let done = 0;
      busy = true;
      try {
        for (const [i, strokes] of lines.entries()) {
          t.firstChild!.textContent = `Reading your writing… (${i + 1} of ${lines.length})`;
          if (!looksLikeWriting(strokes.map(box), others)) continue;
          const latex = (await reader.recognize(rasterizeStrokes(strokes))).trim();
          if (!latex || looksLikeWords(latex) || !strokes.every((s) => board.canvas.getObjects().includes(s))) continue;
          last = null; // each line stands on its own
          told = true;
          await replace(strokes, latex);
          done++;
        }
      } finally {
        busy = false;
        t.remove();
      }
      toast(done
        ? `Turned ${done} line${done === 1 ? '' : 's'} into typed maths. Press Undo to step back a line at a time.`
        : "I couldn't find any maths to convert. Words and drawings are left as they are.", { ms: 4500 });
      return done;
    },
    disable() {
      clearTimeout(timer);
      pending = [];
      settings.set('autoMath', false);
    },
  };
  return api;
}
