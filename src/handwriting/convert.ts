import type { Board } from '../board/board';
import { InkStroke } from '../board/objects';
import { openMathEditor } from '../ui/mathEditor';
import { confirmDialog, toast } from '../ui/overlays';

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
  c.width = Math.ceil(w * scale + pad * 2);
  c.height = Math.ceil(hgt * scale + pad * 2);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(pad, pad);
  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);
  for (const s of strokes) {
    ctx.save();
    const m = s.calcTransformMatrix();
    ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.fillStyle = '#000';
    ctx.fill(s.path2d());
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
