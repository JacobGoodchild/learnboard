import { uid } from '../core/events';
import { saveAsset } from '../lesson/db';
import { h } from '../ui/dom';
import { dialog, toast } from '../ui/overlays';

export interface RenderedPdfPage {
  index: number;
  blob: Blob;
  width: number;
  height: number;
  thumb: string;
}

/** Render the pages of a PDF to images using pdf.js (lazy loaded). */
export async function renderPdf(file: File, onProgress?: (done: number, total: number) => void): Promise<RenderedPdfPage[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: RenderedPdfPage[] = [];
  const total = Math.min(doc.numPages, 60);
  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    // render at ~1600px wide for crisp zooming without huge files
    const scale = Math.min(3, 1600 / base.width);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas } as any).promise;
    const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
    const t = document.createElement('canvas');
    t.width = 180;
    t.height = Math.round((180 * canvas.height) / canvas.width);
    t.getContext('2d')!.drawImage(canvas, 0, 0, t.width, t.height);
    pages.push({ index: i, blob, width: base.width, height: base.height, thumb: t.toDataURL('image/jpeg', 0.7) });
    onProgress?.(i, total);
  }
  return pages;
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: 'display:none' }) as HTMLInputElement;
    input.onchange = () => {
      resolve(input.files?.[0] ?? null);
      input.remove();
    };
    document.body.append(input);
    input.click();
  });
}

export async function storeBlob(blob: Blob): Promise<{ id: string; url: string }> {
  const id = uid('a');
  const url = await saveAsset(id, blob);
  return { id, url };
}

/** Ask which PDF pages to use. Resolves with chosen pages and where to put them. */
export function choosePdfPages(pages: RenderedPdfPage[], name: string): Promise<{ pages: RenderedPdfPage[]; mode: 'new-pages' | 'this-page' } | null> {
  return new Promise((resolve) => {
    let result: { pages: RenderedPdfPage[]; mode: 'new-pages' | 'this-page' } | null = null;
    const d = dialog(`Insert “${name}”`, { wide: true, onClose: () => resolve(result) });
    const chosen = new Set(pages.map((p) => p.index));
    const grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px' });
    const count = h('span', { class: 'hint' });
    const sync = () => (count.textContent = `${chosen.size} of ${pages.length} pages selected`);
    for (const p of pages) {
      const card = h('button', {
        style: 'padding:6px;border-radius:10px;border:2px solid var(--accent);background:var(--surface);display:flex;flex-direction:column;gap:4px;align-items:center',
        onclick: () => {
          if (chosen.has(p.index)) chosen.delete(p.index);
          else chosen.add(p.index);
          card.style.borderColor = chosen.has(p.index) ? 'var(--accent)' : 'var(--border)';
          card.style.opacity = chosen.has(p.index) ? '1' : '0.55';
          sync();
        },
      }, h('img', { src: p.thumb, style: 'width:100%;border-radius:4px;box-shadow:var(--shadow-sm)', alt: `Page ${p.index}` }), h('span', { style: 'font-size:12.5px;font-weight:600' }, `Page ${p.index}`));
      grid.append(card);
    }
    sync();
    const finish = (mode: 'new-pages' | 'this-page') => {
      const list = pages.filter((p) => chosen.has(p.index));
      if (!list.length) return toast('Choose at least one page');
      result = { pages: list, mode };
      d.close();
    };
    d.body.append(h('p', { style: 'margin:0 0 12px;color:var(--text-2);font-size:14px' }, 'Click pages to include or leave them out. Each page goes on the board as a picture you can write on.'), grid);
    d.foot.append(
      count,
      h('button', { class: 'btn', onclick: () => finish('this-page') }, 'Put on this page'),
      h('button', { class: 'btn primary', onclick: () => finish('new-pages') }, 'One board page each'),
    );
  });
}

export function downloadUrl(url: string, filename: string) {
  const a = h('a', { href: url, download: filename, style: 'display:none' });
  document.body.append(a);
  a.click();
  a.remove();
}

export function safeName(s: string) {
  return (s || 'lesson').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'lesson';
}

export const canUseCamera = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/**
 * Take a photo with the camera, e.g. of working on paper. Prefers the camera on the back of a
 * tablet or phone. The picture stays on this device like any other image on the board.
 */
export function takePhoto(): Promise<File | null> {
  return new Promise((resolve) => {
    let result: File | null = null;
    let stream: MediaStream | null = null;
    let facing: 'environment' | 'user' = 'environment';
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    const d = dialog('Take a photo', {
      wide: true,
      onClose: () => {
        stop();
        resolve(result);
      },
    });
    const video = h('video', {
      autoplay: true,
      muted: true,
      playsinline: true,
      style: 'width:100%;max-height:60vh;border-radius:10px;background:#111;display:block;object-fit:contain',
    }) as HTMLVideoElement;
    video.muted = true;
    const status = h('span', { class: 'hint keep' }, 'Starting the camera…');
    const snap = h('button', { class: 'btn primary', disabled: true, onclick: () => capture() }, 'Take photo') as HTMLButtonElement;
    const flip = h('button', { class: 'btn', style: 'display:none', onclick: () => void start(facing === 'environment' ? 'user' : 'environment') }, 'Switch camera');

    const start = async (want: typeof facing) => {
      stop();
      snap.disabled = true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: want, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      } catch (e) {
        const name = (e as DOMException).name;
        status.textContent =
          name === 'NotAllowedError'
            ? 'The camera is blocked. Allow it in the address bar, then try again.'
            : name === 'NotFoundError'
              ? 'No camera was found.'
              : "The camera couldn't be started. Another app might be using it.";
        return;
      }
      facing = want;
      video.srcObject = stream;
      status.textContent = 'Hold the page flat and fill the frame.';
      snap.disabled = false;
      const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((x) => x.kind === 'videoinput');
      flip.style.display = cams.length > 1 ? '' : 'none';
    };

    const capture = () => {
      const w = video.videoWidth;
      const hh = video.videoHeight;
      if (!w || !hh) return;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = hh;
      c.getContext('2d')!.drawImage(video, 0, 0, w, hh);
      c.toBlob(
        (blob) => {
          if (!blob) return toast("Couldn't take the photo. Try again.");
          result = new File([blob], `photo-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.jpg`, { type: 'image/jpeg' });
          d.close();
        },
        'image/jpeg',
        0.88,
      );
    };

    d.body.append(video);
    d.foot.append(status, flip, h('button', { class: 'btn', onclick: () => d.close() }, 'Cancel'), snap);
    void start(facing);
  });
}
