import { Plus, Trash2 } from 'lucide';
import type { Board } from '../board/board';
import { GraphObject, type GraphFn } from '../board/objects';
import { inkColorFor } from '../board/paper';
import { parseGraph } from '../math/expr';
import { h, icon, clear } from './dom';
import { dialog } from './overlays';

const CURVE_COLORS = ['#2f6fd6', '#d6453d', '#2f9a5a', '#7c4dd6', '#e07b28'];

/** Draw a GraphObject's content into a plain canvas (used for previews and gallery cards). */
export function drawGraphPreview(canvas: HTMLCanvasElement, g: GraphObject) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 400;
  const hh = canvas.clientHeight || 240;
  canvas.width = w * dpr;
  canvas.height = hh * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, hh);
  g.set({ width: w, height: hh, scaleX: 1, scaleY: 1 });
  ctx.translate(w / 2, hh / 2);
  g._render(ctx);
}

export function openGraphEditor(board: Board, target?: GraphObject, initial?: string) {
  const d = dialog(target ? 'Edit graph' : 'Plot a graph', { wide: true });
  const ink = inkColorFor(board.paper);
  const fns: GraphFn[] = target ? target.fns.map((f) => ({ ...f })) : [{ expr: initial ?? 'y = x^2 - 2x - 3', color: CURVE_COLORS[0] }];
  const range = {
    xMin: target?.xMin ?? -5,
    xMax: target?.xMax ?? 5,
    yMin: target?.yMin ?? -5,
    yMax: target?.yMax ?? 5,
  };
  let showGrid = target?.showGrid ?? true;
  let showKey = target?.showKey ?? true;
  let showPoints = target?.showPoints ?? false;

  const preview = h('canvas', { class: 'graph-preview' });
  const list = h('div');
  const temp = new GraphObject({ axisColor: '#1d2433' });

  const redraw = () => {
    temp.fns = fns.filter((f) => f.expr.trim());
    Object.assign(temp, range, { showGrid, showKey, showPoints });
    const dark = document.documentElement.dataset.theme === 'dark';
    temp.axisColor = dark ? '#e6e9ee' : '#1d2433';
    temp.gridColor = dark ? 'rgba(200,215,235,0.14)' : 'rgba(80,100,130,0.16)';
    drawGraphPreview(preview, temp);
  };

  const renderList = () => {
    clear(list);
    fns.forEach((f, i) => {
      const err = h('div', { class: 'err' });
      const inp = h('input', {
        class: 'input',
        value: f.expr,
        placeholder: 'y = 2sin(x) + 1',
        spellcheck: false,
        autocapitalize: 'off',
        'aria-label': `Equation ${i + 1}`,
        oninput: () => {
          f.expr = inp.value;
          check();
          redraw();
        },
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') place();
        },
      }) as HTMLInputElement;
      const check = () => {
        err.textContent = '';
        if (!f.expr.trim()) return;
        try {
          parseGraph(f.expr);
        } catch (e) {
          err.textContent = (e as Error).message;
        }
      };
      check();
      const sw = h('input', {
        type: 'color',
        value: f.color,
        style: 'width:34px;height:34px;border:0;background:none;padding:0;flex:none',
        'aria-label': 'Curve colour',
        oninput: () => {
          f.color = sw.value;
          redraw();
        },
      }) as HTMLInputElement;
      list.append(
        h('div', { class: 'fn-row' }, sw, inp, fns.length > 1 && h('button', { class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { fns.splice(i, 1); renderList(); redraw(); } }, icon(Trash2, 17))),
        err,
      );
      if (i === fns.length - 1) setTimeout(() => inp.focus());
    });
    list.append(
      h('button', {
        class: 'btn ghost',
        style: 'margin:2px 0 10px',
        onclick: () => {
          fns.push({ expr: '', color: CURVE_COLORS[fns.length % CURVE_COLORS.length] });
          renderList();
        },
      }, icon(Plus, 17), 'Add another'),
    );
  };

  const num = (key: keyof typeof range, label: string) =>
    h('label', { class: 'field', style: 'margin:0' },
      h('span', { class: 'field-label' }, label),
      h('input', {
        class: 'input',
        type: 'number',
        step: 'any',
        value: String(range[key]),
        oninput: (e: Event) => {
          const v = parseFloat((e.target as HTMLInputElement).value);
          if (Number.isFinite(v)) {
            range[key] = v;
            if (range.xMax > range.xMin && range.yMax > range.yMin) redraw();
          }
        },
      }),
    );

  d.body.append(
    preview,
    list,
    h('div', { class: 'row', style: 'gap:10px;align-items:flex-end' }, num('xMin', 'x from'), num('xMax', 'x to'), num('yMin', 'y from'), num('yMax', 'y to')),
    h('label', { class: 'check', style: 'margin-top:8px' },
      h('input', { type: 'checkbox', checked: showGrid, onchange: (e: Event) => { showGrid = (e.target as HTMLInputElement).checked; redraw(); } }),
      'Show grid lines'),
    h('label', { class: 'check', style: 'margin-top:4px' },
      h('input', { type: 'checkbox', checked: showKey, onchange: (e: Event) => { showKey = (e.target as HTMLInputElement).checked; redraw(); } }),
      'Show a key of the equations'),
    h('label', { class: 'check', style: 'margin-top:4px' },
      h('input', { type: 'checkbox', checked: showPoints, onchange: (e: Event) => { showPoints = (e.target as HTMLInputElement).checked; redraw(); } }),
      'Mark key points (where it crosses the axes, turning points, where curves meet)'),
    h('p', { class: 'help', style: 'font-size:13px;color:var(--text-2);margin:6px 0 0' },
      'Write equations like y = 3x^2 - 2, y = sin(2x), y = e^(-x), y = |x - 1|, y = 1/x or x = 2. Leave all equations blank for empty axes.'),
  );

  const place = () => {
    if (!(range.xMax > range.xMin && range.yMax > range.yMin)) return;
    const clean = fns.filter((f) => f.expr.trim());
    if (target) {
      target.fns = clean;
      Object.assign(target, range, { showGrid, showKey, showPoints });
      target.dirty = true;
      board.canvas.requestRenderAll();
      board.commit();
    } else {
      const c = board.viewCenter();
      const g = new GraphObject({
        left: c.x,
        top: c.y,
        width: 520,
        height: 390,
        fns: clean,
        ...range,
        showGrid,
        showKey,
        showPoints,
        axisColor: ink,
        gridColor: board.paper === 'dark' ? 'rgba(200, 215, 235, 0.14)' : 'rgba(80, 100, 130, 0.16)',
      });
      board.findFreeSpot(g);
      board.add(g, { select: true });
    }
    d.close();
  };

  d.foot.append(
    h('span', { class: 'hint' }, 'Double-click a graph on the board to change it'),
    h('button', { class: 'btn', onclick: () => d.close() }, 'Cancel'),
    h('button', { class: 'btn primary', onclick: place }, target ? 'Update' : 'Place on board'),
  );
  renderList();
  requestAnimationFrame(redraw);
}
