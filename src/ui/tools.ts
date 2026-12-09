import { getAnimation } from '../animations/library';
import { parseGraph } from '../math/expr';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Atom,
  ChartSpline,
  Circle,
  Copy,
  Eraser,
  Hand,
  Highlighter,
  ImagePlus,
  Lock,
  LockOpen,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pen,
  PenLine,
  Pencil,
  Sigma,
  Square,
  StickyNote as StickyIcon,
  Trash2,
  Triangle,
  Type,
  WandSparkles,
  ScanText,
  Zap,
  ClipboardCopy,
  MessageCircleQuestion,
} from 'lucide';
import type { Board, Tool } from '../board/board';
import { InkStroke, MathObject, GraphObject, EmbedObject } from '../board/objects';
import { inkColorFor } from '../board/paper';
import { h, icon, clear, modKey } from './dom';
import { menu, popover, toast } from './overlays';

export const PEN_COLORS = ['ink', '#d6453d', '#2f6fd6', '#2f9a5a', '#e07b28', '#7c4dd6'];
export const HIGHLIGHT_COLORS = ['#facc15', '#4ade80', '#f472b6', '#60a5fa', '#fb923c'];
export const STICKY_COLORS = ['#fde68a', '#bbf7d0', '#fbcfe8', '#bfdbfe', '#fed7aa'];

interface ToolDef {
  id: Tool;
  label: string;
  key: string;
  icon: any;
}

const SHAPES: ToolDef[] = [
  { id: 'line', label: 'Line', key: 'L', icon: Minus },
  { id: 'arrow', label: 'Arrow', key: 'A', icon: MoveUpRight },
  { id: 'rect', label: 'Rectangle', key: 'R', icon: Square },
  { id: 'ellipse', label: 'Circle / ellipse', key: 'O', icon: Circle },
  { id: 'triangle', label: 'Triangle', key: 'Y', icon: Triangle },
];

export const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  h: 'hand',
  p: 'pen',
  i: 'highlighter',
  e: 'eraser',
  l: 'line',
  a: 'arrow',
  r: 'rect',
  o: 'ellipse',
  y: 'triangle',
  t: 'text',
  n: 'sticky',
  k: 'laser',
};

export interface RailActions {
  openMath: () => void;
  openGraph: (initial?: string) => void;
  insertFile: () => void;
  openAnimations: () => void;
  convertInk: () => void;
  /** Instant maths: is it on, and switch it. */
  autoMath: { on: () => boolean; toggle: () => void; convertAll: () => void };
  askAbout: () => void;
}

/** Can this LaTeX be drawn as a graph (e.g. "y = x^2 - 4" or "f(x) = \\sin x")? */
function plottable(latex: string) {
  if (!/x/.test(latex.replace(/\\[a-zA-Z]+/g, ''))) return false;
  try {
    parseGraph(latex);
    return true;
  } catch {
    return false;
  }
}

export function buildToolRail(board: Board, actions: RailActions) {
  const btns = new Map<Tool, HTMLButtonElement>();
  let lastShape: Tool = 'arrow';

  const toolBtn = (def: ToolDef) => {
    const b = h(
      'button',
      {
        class: 'icon-btn',
        'aria-label': def.label,
        'data-tip': `${def.label}  ${def.key}`,
        'data-tip-pos': 'right',
        onclick: () => board.setTool(def.id),
      },
      icon(def.icon, 21),
    );
    btns.set(def.id, b);
    return b;
  };

  const shapeBtn = h('button', {
    class: 'icon-btn',
    'aria-label': 'Shapes',
    'data-tip': 'Shapes',
    'data-tip-pos': 'right',
    onclick: () => {
      if (!SHAPES.some((s) => s.id === board.tool)) board.setTool(lastShape);
      popover(
        shapeBtn,
        menu([
          { title: 'Shapes' },
          ...SHAPES.map((s) => ({ label: s.label, icon: s.icon, kbd: s.key, active: board.tool === s.id, run: () => board.setTool(s.id) })),
        ]),
        'right',
      );
    },
  });
  const setShapeIcon = (t: Tool) => {
    const def = SHAPES.find((s) => s.id === t) ?? SHAPES[1];
    clear(shapeBtn);
    shapeBtn.append(icon(def.icon, 21), h('span', { class: 'more' }));
  };
  setShapeIcon(lastShape);

  const action = (label: string, ico: any, run: () => void, key?: string) =>
    h(
      'button',
      { class: 'icon-btn', 'aria-label': label, 'data-tip': key ? `${label}  ${key}` : label, 'data-tip-pos': 'right', onclick: run },
      icon(ico, 21),
    );

  const penDot = h('span', { class: 'swatch-dot' });
  const rail = h(
    'div',
    { class: 'toolrail panel', role: 'toolbar', 'aria-label': 'Board tools', 'aria-orientation': 'vertical' },
    toolBtn({ id: 'select', label: 'Select', key: 'V', icon: MousePointer2 }),
    toolBtn({ id: 'hand', label: 'Move around', key: 'H', icon: Hand }),
    h('div', { class: 'sep' }),
    toolBtn({ id: 'pen', label: 'Pen', key: 'P', icon: Pen }),
    toolBtn({ id: 'highlighter', label: 'Highlighter', key: 'I', icon: Highlighter }),
    toolBtn({ id: 'eraser', label: 'Eraser', key: 'E', icon: Eraser }),
    shapeBtn,
    toolBtn({ id: 'text', label: 'Text', key: 'T', icon: Type }),
    toolBtn({ id: 'sticky', label: 'Sticky note', key: 'N', icon: StickyIcon }),
    h('div', { class: 'sep' }),
    action('Maths (LaTeX)', Sigma, actions.openMath, 'M'),
    action('Plot a graph', ChartSpline, () => actions.openGraph(), 'G'),
    action('Insert image, PDF or photo', ImagePlus, actions.insertFile),
    action('Animations & tools', Atom, actions.openAnimations),
    h('div', { class: 'sep' }),
    toolBtn({ id: 'laser', label: 'Laser pointer', key: 'K', icon: Zap }),
  );
  btns.get('pen')!.append(penDot);

  const sync = () => {
    for (const [t, b] of btns) {
      b.classList.toggle('active', t === board.tool);
      b.setAttribute('aria-pressed', String(t === board.tool));
    }
    const isShape = SHAPES.some((s) => s.id === board.tool);
    if (isShape) {
      lastShape = board.tool;
      setShapeIcon(lastShape);
    }
    shapeBtn.classList.toggle('active', isShape);
    penDot.style.background = board.style.color;
  };
  board.on('tool', sync);
  board.on('style', sync);
  sync();
  return rail;
}

/* ---------------- Contextual options bar ---------------- */

export function buildOptionsBar(board: Board, actions: RailActions) {
  const bar = h('div', { class: 'optbar panel', role: 'toolbar', 'aria-label': 'Tool options' });

  const swatches = (colors: string[], current: string, pick: (c: string) => void) =>
    colors.map((c) => {
      const real = c === 'ink' ? inkColorFor(board.paper) : c;
      return h('button', {
        class: 'swatch' + (real.toLowerCase() === current.toLowerCase() ? ' active' : ''),
        style: { background: real },
        'aria-label': c === 'ink' ? 'Ink colour' : `Colour ${c}`,
        onclick: () => pick(real),
      });
    });

  const sizes = (list: number[], current: number, pick: (n: number) => void, scale = 1) =>
    list.map((n) =>
      h(
        'button',
        { class: 'size-btn' + (n === current ? ' active' : ''), 'aria-label': `Size ${n}`, onclick: () => pick(n) },
        h('span', { style: { width: Math.min(22, Math.max(4, n * scale)) + 'px', height: Math.min(22, Math.max(4, n * scale)) + 'px' } }),
      ),
    );

  const sep = () => h('div', { class: 'divider' });
  const label = (t: string) => h('span', { class: 'label' }, t);
  const btn = (text: string, ico: any, run: () => void, tip?: string) =>
    h('button', { class: 'btn ghost', style: 'height:32px;padding:0 9px', onclick: run, 'data-tip': tip, 'data-tip-pos': 'bottom' }, icon(ico, 17), text);
  const iconBtn = (tip: string, ico: any, run: () => void) =>
    h('button', { class: 'icon-btn', style: 'width:34px;height:34px', 'aria-label': tip, 'data-tip': tip, 'data-tip-pos': 'bottom', onclick: run }, icon(ico, 18));

  const render = () => {
    clear(bar);
    const s = board.style;
    const t = board.tool;
    if (t === 'pen') {
      bar.append(
        ...swatches(PEN_COLORS, s.color, (c) => board.setStyle({ color: c })),
        sep(),
        ...sizes([2, 4, 7, 12], s.penSize, (n) => board.setStyle({ penSize: n }), 1.4),
        sep(),
        h('button', {
          class: 'btn ghost' + (actions.autoMath.on() ? ' active' : ''),
          style: 'height:32px;padding:0 9px',
          'aria-pressed': String(actions.autoMath.on()),
          'data-tip': actions.autoMath.on() ? 'Instant maths is on: pause after writing and it becomes typed maths' : 'Turn handwriting into typed maths automatically when you pause',
          'data-tip-pos': 'bottom',
          onclick: () => actions.autoMath.toggle(),
        }, icon(WandSparkles, 17), 'Instant maths'),
        h('button', {
          class: 'btn ghost icon',
          style: 'height:32px;width:32px',
          'aria-label': 'Turn all the handwriting on this page into typed maths',
          'data-tip': 'Turn all the handwriting on this page into typed maths',
          'data-tip-pos': 'bottom',
          onclick: () => actions.autoMath.convertAll(),
        }, icon(ScanText, 17)),
      );
    } else if (t === 'highlighter') {
      bar.append(
        ...swatches(HIGHLIGHT_COLORS, s.highlighterColor, (c) => board.setStyle({ highlighterColor: c })),
        sep(),
        ...sizes([14, 22, 34], s.highlighterSize, (n) => board.setStyle({ highlighterSize: n }), 0.55),
      );
    } else if (t === 'eraser') {
      bar.append(
        h(
          'div',
          { class: 'seg' },
          h('button', { class: s.eraserMode === 'stroke' ? 'active' : '', onclick: () => board.setStyle({ eraserMode: 'stroke' }) }, 'Whole strokes'),
          h('button', { class: s.eraserMode === 'area' ? 'active' : '', onclick: () => board.setStyle({ eraserMode: 'area' }) }, 'Rub out area'),
        ),
        sep(),
        ...sizes([14, 24, 48], s.eraserSize, (n) => board.setStyle({ eraserSize: n }), 0.42),
      );
    } else if (['line', 'arrow', 'rect', 'ellipse', 'triangle'].includes(t)) {
      bar.append(
        ...swatches(PEN_COLORS, s.color, (c) => board.setStyle({ color: c })),
        sep(),
        ...sizes([2, 3, 5, 8], s.shapeSize, (n) => board.setStyle({ shapeSize: n }), 1.6),
        sep(),
        h(
          'div',
          { class: 'seg' },
          t !== 'line' && t !== 'arrow'
            ? h('button', { class: s.shapeFill ? 'active' : '', onclick: () => board.setStyle({ shapeFill: !s.shapeFill }) }, 'Fill')
            : null,
          h('button', { class: s.dashed ? 'active' : '', onclick: () => board.setStyle({ dashed: !s.dashed }) }, 'Dashed'),
        ),
        label('Hold Shift to snap'),
      );
    } else if (t === 'text') {
      bar.append(...swatches(PEN_COLORS, s.color, (c) => board.setStyle({ color: c })), sep(), label('Click the board to type'));
    } else if (t === 'sticky') {
      bar.append(label('Click the board to add a note'));
    } else if (t === 'laser') {
      bar.append(label('Point at things: the trail fades away'));
    } else if (t === 'hand') {
      bar.append(label(`Drag to move. Pinch or ${modKey} + scroll to zoom`));
    } else if (t === 'select') {
      const sel = board.selected();
      if (!sel.length) {
        bar.append(label('Click to select, drag to select many'));
        return;
      }
      const single = sel.length === 1 ? sel[0] : null;
      if (single instanceof MathObject) {
        bar.append(btn('Edit', Pencil, () => board.emit('editMath', single), 'Edit the maths (or double-click it)'));
        if (plottable(single.latex)) bar.append(btn('Plot', ChartSpline, () => actions.openGraph(single.latex), 'Draw the graph of this equation'));
        bar.append(iconBtn('Copy LaTeX', ClipboardCopy, () => {
          navigator.clipboard.writeText(single.latex).then(
            () => toast('LaTeX copied'),
            () => toast("Couldn't copy. Use Edit maths and copy it from there."),
          );
        }));
        bar.append(sep());
      }
      if (single instanceof GraphObject) bar.append(btn('Edit', Pencil, () => board.emit('editGraph', single), 'Edit the graph (or double-click it)'), sep());
      if (single instanceof EmbedObject && !getAnimation(single.animId)?.tool) bar.append(btn('Controls', Pencil, () => board.emit('embedDblClick', single)), sep());
      if (sel.some((o) => o instanceof InkStroke && !o.highlighter)) {
        bar.append(btn('To maths', WandSparkles, actions.convertInk, 'Turn handwriting into LaTeX'), sep());
      }
      if (!sel.every((o) => o instanceof EmbedObject || o.kind === 'image')) {
        bar.append(...swatches(PEN_COLORS, s.color, (c) => board.setStyle({ color: c })), sep());
      }
      if (!sel.every((o) => o instanceof EmbedObject && getAnimation(o.animId)?.tool)) {
        bar.append(btn('Ask tutor', MessageCircleQuestion, actions.askAbout, 'Ask the tutor about what you have selected'), sep());
      }
      const locked = sel.every((o) => (o as any).locked);
      bar.append(
        iconBtn(`Duplicate  ${modKey}+D`, Copy, () => board.duplicate()),
        iconBtn('Bring to front', ArrowUpToLine, () => board.bringForward(true)),
        iconBtn('Send to back', ArrowDownToLine, () => board.sendBackward(true)),
        iconBtn(locked ? 'Unlock' : 'Lock in place', locked ? LockOpen : Lock, () => {
          for (const o of sel) {
            (o as any).locked = !locked;
            o.lockMovementX = o.lockMovementY = o.lockRotation = o.lockScalingX = o.lockScalingY = !locked;
            o.hasControls = locked;
          }
          board.canvas.requestRenderAll();
          board.commit();
          render();
        }),
        iconBtn('Delete  Del', Trash2, () => board.deleteSelection()),
      );
    }
  };
  // too wide for the screen (phones): fade the edge that has more, so it's clear you can swipe it
  const edges = () => {
    const more = bar.scrollWidth - bar.clientWidth;
    bar.classList.toggle('more-right', more > 4 && bar.scrollLeft < more - 4);
    bar.classList.toggle('more-left', more > 4 && bar.scrollLeft > 4);
  };
  const draw = () => {
    render();
    requestAnimationFrame(edges);
  };
  bar.addEventListener('scroll', edges, { passive: true });
  window.addEventListener('resize', edges);
  board.on('tool', draw);
  board.on('style', draw);
  board.on('selection', draw);
  draw();
  return { el: bar, render: draw };
}

export { PenLine };
