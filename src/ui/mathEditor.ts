import type { Board } from '../board/board';
import { MathObject } from '../board/objects';
import { inkColorFor } from '../board/paper';
import { katexHtml, texError } from '../math/tex';
import { h, clear, modKey } from './dom';
import { dialog, toast } from './overlays';
import { PEN_COLORS } from './tools';

/** Quick-insert templates. "|" marks where the cursor goes. */
/** A short A-level formula sheet: [group, [label, latex][]]. */
export const FORMULAS: [string, [string, string][]][] = [
  ['Algebra', [
    ['Quadratic formula', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'],
    ['Discriminant', '\\Delta = b^2 - 4ac'],
    ['Completing the square', 'x^2 + bx + c = \\left(x + \\frac{b}{2}\\right)^2 - \\frac{b^2}{4} + c'],
    ['Laws of logs', '\\log_a xy = \\log_a x + \\log_a y'],
    ['Arithmetic series', 'S_n = \\frac{n}{2}\\left(2a + (n-1)d\\right)'],
    ['Geometric series', 'S_n = \\frac{a(1 - r^n)}{1 - r}'],
    ['Sum to infinity', 'S_\\infty = \\frac{a}{1 - r},\\ |r| < 1'],
    ['Binomial expansion', '(a+b)^n = \\sum_{r=0}^{n} \\binom{n}{r} a^{n-r} b^r'],
  ]],
  ['Trigonometry', [
    ['Pythagorean identity', '\\sin^2\\theta + \\cos^2\\theta = 1'],
    ['Tan', '\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}'],
    ['Sine rule', '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C}'],
    ['Cosine rule', 'a^2 = b^2 + c^2 - 2bc\\cos A'],
    ['Area of a triangle', '\\text{Area} = \\tfrac{1}{2}ab\\sin C'],
    ['Double angle (sin)', '\\sin 2A = 2\\sin A\\cos A'],
    ['Double angle (cos)', '\\cos 2A = \\cos^2 A - \\sin^2 A'],
    ['Compound angle', '\\sin(A \\pm B) = \\sin A\\cos B \\pm \\cos A\\sin B'],
    ['Arc length and sector', 's = r\\theta,\\quad A = \\tfrac{1}{2}r^2\\theta'],
  ]],
  ['Calculus', [
    ['Power rule', '\\frac{d}{dx}x^n = nx^{n-1}'],
    ['Chain rule', '\\frac{dy}{dx} = \\frac{dy}{du}\\cdot\\frac{du}{dx}'],
    ['Product rule', '\\frac{d}{dx}(uv) = u\\frac{dv}{dx} + v\\frac{du}{dx}'],
    ['Quotient rule', '\\frac{d}{dx}\\left(\\frac{u}{v}\\right) = \\frac{v\\frac{du}{dx} - u\\frac{dv}{dx}}{v^2}'],
    ['Integrating powers', '\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + c'],
    ['Integration by parts', '\\int u\\frac{dv}{dx}\\,dx = uv - \\int v\\frac{du}{dx}\\,dx'],
    ['First principles', "f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}"],
  ]],
  ['Mechanics & stats', [
    ['suvat', 'v = u + at'],
    ['suvat', 's = ut + \\tfrac{1}{2}at^2'],
    ['suvat', 'v^2 = u^2 + 2as'],
    ['suvat', 's = \\tfrac{1}{2}(u + v)t'],
    ["Newton's second law", 'F = ma'],
    ['Binomial probability', 'P(X = r) = \\binom{n}{r} p^r (1-p)^{n-r}'],
    ['Standardising', 'Z = \\frac{X - \\mu}{\\sigma}'],
  ]],
];

export const QUICK: Record<string, [string, string][]> = {
  Basics: [
    ['\\frac{|}{}', '\\frac{a}{b}'],
    ['^{|}', 'x^{n}'],
    ['_{|}', 'x_{n}'],
    ['\\sqrt{|}', '\\sqrt{x}'],
    ['\\sqrt[|]{}', '\\sqrt[n]{x}'],
    ['\\pm ', '\\pm'],
    ['\\times ', '\\times'],
    ['\\div ', '\\div'],
    ['\\cdot ', '\\cdot'],
    ['\\leq ', '\\leq'],
    ['\\geq ', '\\geq'],
    ['\\neq ', '\\neq'],
    ['\\approx ', '\\approx'],
    ['\\equiv ', '\\equiv'],
    ['\\infty', '\\infty'],
    ['\\left| | \\right|', '|x|'],
    ['\\left( | \\right)', '\\left(\\,\\right)'],
    ['\\therefore ', '\\therefore'],
    ['\\Rightarrow ', '\\Rightarrow'],
    ['\\Leftrightarrow ', '\\Leftrightarrow'],
    ['^{\\circ}', '30^{\\circ}'],
    ['\\text{|}', '\\text{abc}'],
  ],
  Calculus: [
    ['\\frac{dy}{dx}', '\\frac{dy}{dx}'],
    ['\\frac{d^2y}{dx^2}', '\\frac{d^2y}{dx^2}'],
    ["f'(x)", "f'(x)"],
    ['\\int | \\, dx', '\\int f\\,dx'],
    ['\\int_{|}^{} \\, dx', '\\int_a^b'],
    ['\\sum_{r=1}^{n} |', '\\sum_{r=1}^{n}'],
    ['\\prod_{r=1}^{n} |', '\\prod_{r=1}^{n}'],
    ['\\lim_{x \\to |}', '\\lim_{x\\to a}'],
    ['\\frac{\\partial |}{\\partial x}', '\\frac{\\partial f}{\\partial x}'],
    ['\\left[ | \\right]_{a}^{b}', '\\big[\\,\\big]_a^b'],
    ['e^{|}', 'e^{x}'],
    ['\\ln |', '\\ln x'],
    ['\\delta x', '\\delta x'],
    ['\\dot{x}', '\\dot{x}'],
    ['\\ddot{x}', '\\ddot{x}'],
  ],
  Greek: [
    ['\\alpha', '\\alpha'],
    ['\\beta', '\\beta'],
    ['\\gamma', '\\gamma'],
    ['\\delta', '\\delta'],
    ['\\epsilon', '\\epsilon'],
    ['\\theta', '\\theta'],
    ['\\lambda', '\\lambda'],
    ['\\mu', '\\mu'],
    ['\\pi', '\\pi'],
    ['\\rho', '\\rho'],
    ['\\sigma', '\\sigma'],
    ['\\tau', '\\tau'],
    ['\\phi', '\\phi'],
    ['\\omega', '\\omega'],
    ['\\Delta', '\\Delta'],
    ['\\Sigma', '\\Sigma'],
    ['\\Omega', '\\Omega'],
    ['\\Phi', '\\Phi'],
  ],
  'Vectors & matrices': [
    ['\\mathbf{|}', '\\mathbf{a}'],
    ['\\vec{|}', '\\vec{v}'],
    ['\\overrightarrow{|}', '\\overrightarrow{AB}'],
    ['\\hat{|}', '\\hat{i}'],
    ['\\begin{pmatrix} | \\\\  \\end{pmatrix}', '\\begin{pmatrix}x\\\\y\\end{pmatrix}'],
    ['\\begin{pmatrix} | \\\\  \\\\  \\end{pmatrix}', '\\begin{pmatrix}x\\\\y\\\\z\\end{pmatrix}'],
    ['\\begin{pmatrix} | &  \\\\  &  \\end{pmatrix}', '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}'],
    ['\\begin{pmatrix} | &  &  \\\\  &  &  \\\\  &  &  \\end{pmatrix}', '\\begin{pmatrix}\\cdot&\\cdot&\\cdot\\\\\\cdot&\\cdot&\\cdot\\\\\\cdot&\\cdot&\\cdot\\end{pmatrix}'],
    ['\\begin{vmatrix} | &  \\\\  &  \\end{vmatrix}', '\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}'],
    ['\\mathbf{a} \\cdot \\mathbf{b}', '\\mathbf{a}\\cdot\\mathbf{b}'],
    ['\\mathbf{a} \\times \\mathbf{b}', '\\mathbf{a}\\times\\mathbf{b}'],
    ['\\left| \\mathbf{|} \\right|', '|\\mathbf{a}|'],
    ['\\mathbf{M}^{-1}', '\\mathbf{M}^{-1}'],
    ['\\mathbf{M}^{T}', '\\mathbf{M}^{T}'],
  ],
  'Functions & sets': [
    ['\\sin |', '\\sin'],
    ['\\cos |', '\\cos'],
    ['\\tan |', '\\tan'],
    ['\\arcsin |', '\\arcsin'],
    ['\\log_{|}', '\\log_a'],
    ['f^{-1}(x)', 'f^{-1}(x)'],
    ['f \\circ g', 'f\\circ g'],
    ['\\in ', '\\in'],
    ['\\notin ', '\\notin'],
    ['\\mathbb{R}', '\\mathbb{R}'],
    ['\\mathbb{Z}', '\\mathbb{Z}'],
    ['\\mathbb{N}', '\\mathbb{N}'],
    ['\\mathbb{C}', '\\mathbb{C}'],
    ['\\cup ', '\\cup'],
    ['\\cap ', '\\cap'],
    ['\\subset ', '\\subset'],
    ['\\forall ', '\\forall'],
    ['\\exists ', '\\exists'],
    ['z^{*}', 'z^{*}'],
    ['\\arg z', '\\arg z'],
    ['\\binom{|}{}', '\\binom{n}{r}'],
    ['\\begin{cases} | & \\\\  & \\end{cases}', '\\begin{cases}a\\\\b\\end{cases}'],
    ['\\begin{aligned} | &=  \\\\ &=  \\end{aligned}', '\\begin{aligned}x&=1\\\\y&=2\\end{aligned}'],
  ],
};

const SIZES: [string, number][] = [
  ['S', 24],
  ['M', 32],
  ['L', 44],
];

let lastSize = 32;
let lastTab = 'Basics';

/** Open the maths editor. If `target` is given, edits it in place. */
export function openMathEditor(
  board: Board,
  target?: MathObject,
  initial = '',
  opts: { onPlaced?: (obj: MathObject) => void; note?: string } = {},
) {
  const d = dialog(target ? 'Edit maths' : 'Add maths', { wide: true });
  let color = target?.mathColor ?? board.style.color;
  let size = target?.mathSize ?? lastSize;

  const preview = h('div', { class: 'math-preview', 'aria-live': 'polite' });
  const ta = h('textarea', {
    class: 'input code',
    rows: 3,
    spellcheck: false,
    autocapitalize: 'off',
    'aria-label': 'LaTeX',
    placeholder: 'Type LaTeX, e.g.  x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
  }) as HTMLTextAreaElement;
  ta.value = target?.latex ?? initial;

  const update = () => {
    const tex = ta.value.trim();
    clear(preview);
    if (!tex) {
      preview.append(h('span', { class: 'placeholder' }, 'Your maths appears here as you type'));
      return;
    }
    const err = texError(tex);
    const out = h('div', { style: { color } });
    out.innerHTML = katexHtml(tex, true);
    preview.append(out);
    if (err) preview.append(h('div', { class: 'err' }, err));
  };
  ta.addEventListener('input', update);

  const insert = (tpl: string) => {
    const cursor = tpl.indexOf('|');
    const text = tpl.replace('|', '');
    const { selectionStart: s, selectionEnd: e, value } = ta;
    const selected = value.slice(s, e);
    // wrap the selection in the template where it makes sense
    const filled = cursor >= 0 && selected ? text.slice(0, cursor) + selected + text.slice(cursor) : text;
    ta.value = value.slice(0, s) + filled + value.slice(e);
    const pos = s + (cursor >= 0 ? cursor + (selected ? selected.length : 0) : filled.length);
    ta.focus();
    ta.setSelectionRange(pos, pos);
    update();
  };

  const tabsEl = h('div', { class: 'quick-tabs seg', role: 'tablist' });
  const grid = h('div', { class: 'quick-grid' });
  const showTab = (name: string) => {
    lastTab = name;
    clear(tabsEl);
    for (const n of [...Object.keys(QUICK), 'Formulas']) {
      tabsEl.append(h('button', { class: n === name ? 'active' : '', role: 'tab', onclick: () => showTab(n) }, n));
    }
    clear(grid);
    grid.classList.toggle('formula-list', name === 'Formulas');
    if (name === 'Formulas') {
      for (const [group, items] of FORMULAS) {
        grid.append(h('div', { class: 'formula-group' }, group));
        for (const [label, tex] of items) {
          const f = h('span', { class: 'formula-tex' });
          f.innerHTML = katexHtml('\\displaystyle ' + tex, false);
          grid.append(h('button', { title: 'Insert: ' + label, onclick: () => insert(tex) }, h('span', { class: 'formula-label' }, label), f));
        }
      }
      return;
    }
    for (const [tpl, show] of QUICK[name]) {
      const b = h('button', { title: tpl.replace('|', ''), onclick: () => insert(tpl) });
      b.innerHTML = katexHtml(show, false);
      grid.append(b);
    }
  };
  showTab(lastTab);

  const colorRow = h('div', { class: 'row', style: 'gap:6px;flex:none' });
  const renderColors = () => {
    clear(colorRow);
    for (const c of PEN_COLORS) {
      const real = c === 'ink' ? inkColorFor(board.paper) : c;
      colorRow.append(
        h('button', {
          class: 'swatch' + (real === color ? ' active' : ''),
          style: { background: real, flex: 'none' },
          'aria-label': 'Colour',
          onclick: () => {
            color = real;
            renderColors();
            update();
          },
        }),
      );
    }
  };
  renderColors();
  const sizeSeg = h('div', { class: 'seg' });
  const renderSizes = () => {
    clear(sizeSeg);
    for (const [l, n] of SIZES) {
      sizeSeg.append(h('button', { class: n === size ? 'active' : '', onclick: () => { size = n; renderSizes(); } }, l));
    }
  };
  renderSizes();

  d.body.append(
    ...(opts.note ? [h('div', { class: 'note', style: 'margin-bottom:10px' }, opts.note)] : []),
    preview,
    ta,
    h('div', { class: 'row', style: 'margin-top:10px;justify-content:space-between' }, colorRow, h('div', { class: 'row', style: 'flex:none;gap:8px' }, h('span', { class: 'field-label' }, 'Size'), sizeSeg)),
    tabsEl,
    grid,
  );

  const place = async () => {
    const tex = ta.value.trim();
    if (!tex) return ta.focus();
    try {
      if (target) {
        const sizeChanged = size !== target.mathSize;
        if (sizeChanged) {
          const ratio = size / target.mathSize;
          target.mathSize = size;
          target.scaleX *= ratio;
          target.scaleY *= ratio;
        }
        await target.update(tex, color);
        board.canvas.requestRenderAll();
        board.commit();
      } else {
        lastSize = size;
        const c = board.viewCenter();
        const obj = await MathObject.create(tex, { color, size, left: c.x, top: c.y });
        if (!opts.onPlaced) board.findFreeSpot(obj);
        board.add(obj, { select: true, commit: !opts.onPlaced });
        opts.onPlaced?.(obj);
      }
      d.close();
    } catch (e) {
      toast((e as Error).message || 'That LaTeX could not be rendered');
    }
  };

  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      place();
    }
  });

  d.foot.append(
    h('span', { class: 'hint' }, `Enter to place · Shift+Enter for a new line · double-click maths on the board to edit`),
    h('button', { class: 'btn', onclick: () => d.close() }, 'Cancel'),
    h('button', { class: 'btn primary', onclick: place }, target ? 'Update' : 'Place on board'),
  );
  update();
  setTimeout(() => {
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  void modKey;
}
