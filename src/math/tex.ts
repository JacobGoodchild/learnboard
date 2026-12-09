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
  const parts = splitMath(text);
  return parts
    .map((p, i) => {
      if (p.type === 'text') {
        // display maths is a block already: no extra blank lines around it
        let v = p.value;
        if (parts[i - 1]?.type === 'display') v = v.replace(/^\s*\n/, '');
        if (parts[i + 1]?.type === 'display') v = v.replace(/\n\s*$/, '');
        return escapeHtml(v)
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

/** Check TeX quickly using KaTeX (sync) — returns a plain-English problem or null. */
export function texError(tex: string): string | null {
  try {
    katex.renderToString(tex, { throwOnError: true, strict: false });
    return null;
  } catch (e) {
    return friendlyTexError((e as Error).message);
  }
}

/** Turn a KaTeX parse error into something a student can act on. */
export function friendlyTexError(message: string): string {
  const m = message.replace(/^KaTeX parse error: /, '');
  let r: RegExpExecArray | null;
  if ((r = /^Undefined control sequence: (\\\w+)/.exec(m))) return `${r[1]} isn't a command I know. Check the spelling.`;
  if (/expected '\}'/.test(m) || /^Expected '\}'/.test(m)) return 'A { is missing its closing }.';
  if (/^Expected 'EOF', got '\}'/.test(m)) return 'There is a } without a matching {.';
  if (/^Expected '\\right'/.test(m)) return '\\left needs a matching \\right (use \\right. for an invisible one).';
  if (/^Expected 'EOF', got '\\right'/.test(m)) return '\\right needs a matching \\left before it.';
  if ((r = /^Expected group after '(.)'/.exec(m))) return `Something needs to follow ${r[1]}, for example x${r[1]}{2}.`;
  if (/^Expected 'EOF', got '&'/.test(m)) return '& only works inside an aligned block or matrix.';
  return m.replace(/ at (position \d+|end of input):.*$/s, '.');
}

/** Close unbalanced braces and \left…\right pairs, the slips language models make most. */
export function repairTex(tex: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < tex.length; i++) {
    const ch = tex[i];
    if (ch === '\\') {
      out += ch + (tex[i + 1] ?? '');
      i++;
      continue;
    }
    if (ch === '{') depth++;
    if (ch === '}') {
      if (depth === 0) continue; // drop a stray closing brace
      depth--;
    }
    out += ch;
  }
  out += '}'.repeat(depth);
  const lefts = (out.match(/\\left\b/g) ?? []).length;
  const rights = (out.match(/\\right\b/g) ?? []).length;
  if (lefts > rights) out += '\\right.'.repeat(lefts - rights);
  return out;
}
