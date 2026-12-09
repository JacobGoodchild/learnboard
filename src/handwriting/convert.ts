import type { Board } from '../board/board';
import { InkStroke } from '../board/objects';
import { openMathEditor } from '../ui/mathEditor';
import { confirmDialog, toast } from '../ui/overlays';
import { groupIntoLines } from './lines';

/**
 * Handwriting → LaTeX.
 *
 * Renders the selected pen strokes to a clean black-on-white image and hands it to a
 * recogniser. The recogniser is pluggable: see `setRecognizer`.
 */
export interface MathRecognizer {
  name: string;
  /** Returns LaTeX for an image of handwritten maths. */
  recognize(image: HTMLCanvasElement, onProgress?: (text: string, progress?: number) => void): Promise<string>;
}

let recognizer: MathRecognizer | null = null;
let loader: (() => Promise<MathRecognizer>) | null = defaultLoader;

/** The built-in reader: Pix2Text-MFR running in the browser, downloaded on first use (after asking). */
async function defaultLoader(): Promise<MathRecognizer> {
  const { loadMfr, isMfrCached, MFR_SIZE_MB } = await import('./mfr');
  if (!(await isMfrCached())) {
    const ok = await confirmDialog(
      'Turn on handwriting reading?',
      `To read handwriting, learnboard needs to download a small maths-reading model (about ${MFR_SIZE_MB} MB, once). ` +
        'It runs on your own device, so your writing never leaves it. The model is Pix2Text-MFR (MIT licence).',
      `Download ${MFR_SIZE_MB} MB`,
    );
    if (!ok) throw new Error('No problem. You can type the maths instead (press M).');
  }
  const t = toast('Getting the handwriting reader ready…', { ms: 600000 });
  try {
    return await loadMfr((text) => (t.firstChild!.textContent = text));
  } finally {
    t.remove();
  }
}

/**
 * The handwriting reader. With `ask`, offers the download if needed (once); without it, only
 * returns the reader if it is already on this device.
 */
export async function ensureReader(ask: boolean): Promise<MathRecognizer | null> {
  if (recognizer) return recognizer;
  if (!ask || !loader) return readerIfAvailable();
  try {
    recognizer = await loader();
  } catch (e) {
    toast((e as Error).message || 'The handwriting reader could not be loaded');
  }
  return recognizer;
}

export function setRecognizer(r: MathRecognizer | null) {
  recognizer = r;
}

export function setRecognizerLoader(fn: () => Promise<MathRecognizer>) {
  loader = fn;
}

/** Draw strokes in black on white, tightly cropped, scaled so the writing is a sensible height. */
export function rasterizeStrokes(strokes: InkStroke[], targetHeight = 96, pad = 16): HTMLCanvasElement {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    const r = s.getBoundingRect();
    minX = Math.min(minX, r.left);
    minY = Math.min(minY, r.top);
    maxX = Math.max(maxX, r.left + r.width);
    maxY = Math.max(maxY, r.top + r.height);
  }
  const w = maxX - minX;
  const hgt = maxY - minY;
  const scale = Math.min(4, Math.max(0.2, targetHeight / Math.max(hgt, 1)));
  const c = document.createElement('canvas');
  // The reader squashes every picture into a square. Something short like "2" or "x" then gets
  // stretched sideways and misread ("Q", "Z", "⊃"), so give it a wide white frame, like the
  // lines of maths it learnt from. (Tested: lone 2, 3 and x went from wrong to right.)
  const inkW = Math.ceil(w * scale + pad * 2);
  c.height = Math.ceil(hgt * scale + pad * 2);
  c.width = Math.max(inkW, c.height * 3);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(pad + (c.width - inkW) / 2, pad);
  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);
  for (const s of strokes) {
    ctx.save();
    const m = s.calcTransformMatrix();
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.fillStyle = '#000';
    const path = s.path2d();
    ctx.fill(path);
    // a thin pen gives faint, spidery lines once shrunk for the reader, which then misreads them
    // (a 2 as a Q): thicken every stroke to a steady pen width, like the writing it learnt from
    const want = (targetHeight * 0.05) / scale; // in board units
    const extra = want - (s.size ?? 4) * 0.8;
    if (extra > 0) {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = extra;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke(path);
    }
    ctx.restore();
  }
  return c;
}

export async function convertInkToMath(board: Board) {
  const strokes = board.selected().filter((o): o is InkStroke => o instanceof InkStroke && !o.highlighter);
  if (!strokes.length) {
    toast('Select some handwriting first (use the Select tool and drag around it)');
    return;
  }
  if (!recognizer && loader) {
    try {
      recognizer = await loader();
    } catch (e) {
      toast((e as Error).message || 'The handwriting reader could not be loaded');
      return;
    }
  }
  if (!recognizer) {
    toast('Handwriting reading is not set up. You can type the maths instead.');
    openMathEditor(board);
    return;
  }
  const img = rasterizeStrokes(strokes);
  const t = toast('Reading your handwriting…', { ms: 120000 });
  try {
    const latex = await recognizer.recognize(img, (text) => (t.firstChild!.textContent = text));
    t.remove();
    if (!latex.trim()) {
      toast("Sorry, I couldn't read that. Try writing a little larger.");
      return;
    }
    const replace = new Set(strokes);
    openMathEditor(board, undefined, latex, {
      onPlaced: (obj) => {
        // put the maths where the writing was, then remove the strokes
        let minX = Infinity;
        let minY = Infinity;
        for (const s of replace) {
          const r = s.getBoundingRect();
          minX = Math.min(minX, r.left);
          minY = Math.min(minY, r.top);
        }
        obj.setPositionByOrigin({ x: minX, y: minY } as any, 'left', 'top');
        obj.setCoords();
        board.canvas.discardActiveObject();
        for (const s of replace) board.canvas.remove(s);
        board.canvas.setActiveObject(obj);
        board.canvas.requestRenderAll();
        board.commit();
      },
      note: `Read by ${recognizer.name}. Check it and fix anything before placing.`,
    });
  } catch (e) {
    t.remove();
    console.error(e);
    toast('Sorry, the handwriting could not be read.');
  }
}

/* ------------------------------------------------------------------ */
/* Reading the student's working for the tutor                         */
/* ------------------------------------------------------------------ */

let quietLoad: Promise<MathRecognizer | null> | null = null;

/** The reader, if it is already downloaded (never starts a download or asks anything). */
async function readerIfAvailable(): Promise<MathRecognizer | null> {
  if (recognizer) return recognizer;
  quietLoad ??= (async () => {
    const { loadMfr, isMfrCached } = await import('./mfr');
    if (!(await isMfrCached())) return null;
    recognizer = await loadMfr();
    return recognizer;
  })().catch(() => null);
  const r = await quietLoad;
  if (!r) quietLoad = null; // try again later, e.g. after the user downloads it
  return r;
}

const strokeIds = new WeakMap<InkStroke, number>();
let nextStrokeId = 1;
const readCache = new Map<string, string>();

/**
 * Read the student's handwriting on the current page, line by line, for the tutor. Returns []
 * if the reader isn't downloaded. Lines already read are remembered, so this is quick.
 */
export async function readStudentWriting(board: Board, maxLines = 8): Promise<string[]> {
  const strokes = board.canvas.getObjects().filter((o): o is InkStroke => o instanceof InkStroke && !o.highlighter && o.author !== 'tutor');
  if (!strokes.length) return [];
  const reader = await readerIfAvailable();
  if (!reader) return [];
  const lines = groupIntoLines(strokes, (s) => {
    const r = s.getBoundingRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }).slice(-maxLines);
  const out: string[] = [];
  for (const line of lines) {
    const key = line
      .map((s) => {
        if (!strokeIds.has(s)) strokeIds.set(s, nextStrokeId++);
        const r = s.getBoundingRect();
        return `${strokeIds.get(s)}@${Math.round(r.left)},${Math.round(r.top)}`;
      })
      .sort()
      .join('|');
    let tex = readCache.get(key);
    if (tex === undefined) {
      try {
        tex = (await reader.recognize(rasterizeStrokes(line))).trim();
      } catch {
        tex = '';
      }
      readCache.set(key, tex);
    }
    if (tex) out.push(tex);
  }
  return out;
}
