import type { Board } from '../board/board';
import { MathObject } from '../board/objects';
import { inkColorFor } from '../board/paper';
import { katexHtml, texError } from '../math/tex';
import { h, icon, clear, modKey } from './dom';
import { dialog, toast } from './overlays';
import { PEN_COLORS } from './tools';

/** Quick-insert templates. "|" marks where the cursor goes. */
export { FORMULAS } from '../math/formulas';
import { FORMULAS } from '../math/formulas';
import { Listener } from '../voice/speech';
import { speechToLatex } from '../voice/spokenMaths';
import { Mic } from 'lucide';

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

  // "Say it": speak the maths and it's written as LaTeX
  let sayBtn: HTMLElement | null = null;
  if (Listener.supported) {
    let mic: Listener | null = null;
    const label = h('span', null, 'Say it');
    sayBtn = h('button', {
      class: 'btn ghost',
      style: 'height:32px;padding:0 10px;flex:none',
      'data-tip': 'Say the maths, e.g. "x squared minus four over two"',
      onclick: () => {
        if (mic?.listening) return mic.stop();
        mic = new Listener();
        const before = ta.value.trim();
        const show = (heard: string) => {
          const tex = speechToLatex(heard);
          if (!tex) return;
          ta.value = before ? `${before} ${tex}` : tex;
          update();
        };
        mic.on('interim', show);
        mic.on('final', (heard) => { show(heard); mic?.stop(); });
        mic.on('state', (st) => {
          const on = st === 'listening';
          sayBtn!.classList.toggle('active', on);
          label.textContent = on ? 'Listening…' : 'Say it';
        });
        mic.on('error', (m) => toast(m, { ms: 6000 }));
        mic.start(false);
      },
    }, icon(Mic, 17), label);
  }

  d.body.append(
    ...(opts.note ? [h('div', { class: 'note', style: 'margin-bottom:10px' }, opts.note)] : []),
    preview,
    ta,
    h('div', { class: 'row', style: 'margin-top:10px;justify-content:space-between' }, colorRow, h('div', { class: 'row', style: 'flex:none;gap:8px' }, ...(sayBtn ? [sayBtn] : []), h('span', { class: 'field-label' }, 'Size'), sizeSeg)),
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
