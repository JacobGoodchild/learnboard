import katex from 'katex';
import 'katex/dist/katex.min.css';

/* ---------- KaTeX: fast HTML rendering for the UI (chat, captions, previews) ---------- */

export function katexHtml(tex: string, display = false): string {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: false, output: 'html' });
  } catch {
    return escapeHtml(tex);
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Split text into plain and maths parts: $$..$$, \[..\], $..$ and \(..\). */
export function splitMath(text: string): { type: 'text' | 'inline' | 'display'; value: string }[] {
  const out: { type: 'text' | 'inline' | 'display'; value: string }[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$((?:\\\$|[^$\n])+?)\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ type: 'text', value: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: 'display', value: m[1].trim() });
    else if (m[2] !== undefined) out.push({ type: 'display', value: m[2].trim() });
    else if (m[3] !== undefined) out.push({ type: 'inline', value: m[3].trim() });
    else out.push({ type: 'inline', value: m[4].trim() });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
  return out;
}

/** Render a message with $maths$ into safe HTML (text is escaped, light **bold** support). */
export function richText(text: string): string {
  return splitMath(text)
    .map((p) => {
      if (p.type === 'text') {
        return escapeHtml(p.value)
          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/\n/g, '<br>');
      }
      return katexHtml(p.value, p.type === 'display');
    })
    .join('');
}

/* ---------- MathJax: crisp standalone SVG for placing maths on the board ---------- */

interface MathJaxDoc {
  convert(tex: string, opts: Record<string, unknown>): unknown;
}
let docPromise: Promise<{ doc: MathJaxDoc; adaptor: any }> | null = null;

function loadMathJax() {
  docPromise ??= (async () => {
    // MathJax reads its version from package.json under Node; give it one in the browser.
    (globalThis as any).PACKAGE_VERSION ??= '3.2.1';
    const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }, { AllPackages }] =
      await Promise.all([
        import('mathjax-full/js/mathjax.js'),
        import('mathjax-full/js/input/tex.js'),
        import('mathjax-full/js/output/svg.js'),
        import('mathjax-full/js/adaptors/liteAdaptor.js'),
        import('mathjax-full/js/handlers/html.js'),
        import('mathjax-full/js/input/tex/AllPackages.js'),
      ]);
    const adaptor = liteAdaptor();
    RegisterHTMLHandler(adaptor);
    const packages = AllPackages.filter((p: string) => !['bussproofs', 'autoload', 'require'].includes(p));
    const doc = mathjax.document('', {
      InputJax: new TeX({ packages, formatError: (_jax: unknown, err: Error) => { throw err; } }),
      OutputJax: new SVG({ fontCache: 'none' }),
    });
    return { doc, adaptor };
  })();
  return docPromise;
}

export interface TexSvg {
  svg: string;
  /** Size in px at the requested font size. */
  width: number;
  height: number;
}

/**
 * Render TeX to a standalone SVG string. `fontSize` is the em size in px.
 * Throws with a readable message if the TeX is invalid.
 */
export async function texToSvg(tex: string, opts: { display?: boolean; fontSize?: number; color?: string } = {}): Promise<TexSvg> {
  const { doc, adaptor } = await loadMathJax();
  const fontSize = opts.fontSize ?? 32;
  const node = doc.convert(tex, { display: opts.display ?? true, em: 16, ex: 8, containerWidth: 80 * 16 });
  const svgNode = adaptor.firstChild(node);
  const exToPx = (v: string | null) => (parseFloat(v || '0') || 0) * fontSize * 0.5;
  const width = exToPx(adaptor.getAttribute(svgNode, 'width'));
  const height = exToPx(adaptor.getAttribute(svgNode, 'height'));
  adaptor.setAttribute(svgNode, 'width', `${width}px`);
  adaptor.setAttribute(svgNode, 'height', `${height}px`);
  adaptor.removeAttribute(svgNode, 'style');
  adaptor.setAttribute(svgNode, 'style', `color:${opts.color ?? '#111'}`);
  let svg = adaptor.outerHTML(svgNode) as string;
  if (!svg.includes('xmlns=')) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  // MathJax marks errors with <g data-mml-node="merror">; treat as failure for a clear message.
  if (svg.includes('data-mml-node="merror"')) {
    const msg = /<title>(.*?)<\/title>/.exec(svg)?.[1];
    throw new Error(msg || 'That LaTeX has an error');
  }
  return { svg, width, height };
}

export function svgToDataUrl(svg: string): string {
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
}

/** Check TeX quickly using KaTeX (sync) — returns an error message or null. */
export function texError(tex: string): string | null {
  try {
    katex.renderToString(tex, { throwOnError: true, strict: false });
    return null;
  } catch (e) {
    return (e as Error).message.replace(/^KaTeX parse error: /, '');
  }
}
