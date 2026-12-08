import { X } from 'lucide';
import { h, icon, onOutside } from './dom';

/* ---------------- Toasts ---------------- */

let toastHost: HTMLElement | null = null;

export function toast(message: string, opts: { action?: { label: string; run: () => void }; ms?: number } = {}) {
  toastHost ??= document.body.appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }));
  const el = h(
    'div',
    { class: 'toast' },
    h('span', null, message),
    opts.action &&
      h('button', {
        onclick: () => {
          opts.action!.run();
          el.remove();
        },
      }, opts.action.label),
  );
  toastHost.append(el);
  setTimeout(() => el.remove(), opts.ms ?? 3200);
  return el;
}

/* ---------------- Popovers ---------------- */

let openPopover: { el: HTMLElement; close: () => void } | null = null;

export function closePopover() {
  openPopover?.close();
}

/** Show a floating panel next to an anchor element. */
export function popover(
  anchor: HTMLElement,
  content: HTMLElement,
  placement: 'right' | 'bottom' | 'top' | 'bottom-end' | 'top-end' = 'bottom',
  onClose?: () => void,
) {
  closePopover();
  const el = h('div', { class: 'popover panel', role: 'menu' }, content);
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  const pr = el.getBoundingClientRect();
  let x = r.left;
  let y = r.bottom + 6;
  if (placement === 'right') {
    x = r.right + 10;
    y = r.top + r.height / 2 - pr.height / 2;
  } else if (placement === 'top') {
    x = r.left + r.width / 2 - pr.width / 2;
    y = r.top - pr.height - 8;
  } else if (placement === 'top-end') {
    x = r.right - pr.width;
    y = r.top - pr.height - 8;
  } else if (placement === 'bottom-end') {
    x = r.right - pr.width;
  }
  x = Math.max(8, Math.min(window.innerWidth - pr.width - 8, x));
  y = Math.max(8, Math.min(window.innerHeight - pr.height - 8, y));
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  const dispose = onOutside(el, () => close(), [anchor]);
  const close = () => {
    dispose();
    el.remove();
    if (openPopover?.el === el) openPopover = null;
    onClose?.();
  };
  openPopover = { el, close };
  return close;
}

export interface MenuItem {
  label: string;
  icon?: any;
  kbd?: string;
  active?: boolean;
  run: () => void;
}

export function menu(items: (MenuItem | 'sep' | { title: string })[]): HTMLElement {
  return h(
    'div',
    { style: 'display:flex;flex-direction:column;min-width:220px' },
    items.map((it) => {
      if (it === 'sep') return h('div', { class: 'menu-sep' });
      if ('title' in it) return h('div', { class: 'menu-title' }, it.title);
      return h(
        'button',
        {
          class: 'menu-item' + (it.active ? ' active' : ''),
          role: 'menuitem',
          onclick: () => {
            closePopover();
            it.run();
          },
        },
        it.icon && icon(it.icon, 17),
        h('span', null, it.label),
        it.kbd && h('span', { class: 'kbd' }, it.kbd),
      );
    }),
  );
}

/* ---------------- Dialogs ---------------- */

export interface DialogHandle {
  el: HTMLElement;
  body: HTMLElement;
  foot: HTMLElement;
  close: () => void;
}

let labelSeq = 0;
function linkLabels(root: HTMLElement) {
  for (const label of root.querySelectorAll<HTMLLabelElement>('.field > label:not([for])')) {
    const control = label.parentElement!.querySelector<HTMLElement>('input, select, textarea');
    if (!control || label.contains(control)) continue;
    if (!control.id) control.id = `lb-field-${++labelSeq}`;
    label.htmlFor = control.id;
  }
}

export function dialog(
  title: string,
  opts: { wide?: boolean; onClose?: () => void; dismissable?: boolean } = {},
): DialogHandle {
  closePopover();
  const body = h('div', { class: 'dialog-body' });
  const foot = h('div', { class: 'dialog-foot' });
  const closeBtn = h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => close() }, icon(X, 19));
  const el = h(
    'div',
    { class: 'dialog' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'dialog-head' }, h('h2', null, title), closeBtn),
    body,
    foot,
  );
  const scrim = h('div', { class: 'scrim' }, el);
  scrim.addEventListener('pointerdown', (e) => {
    if (e.target === scrim && opts.dismissable !== false) close();
  });
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  document.addEventListener('keydown', key, true);
  document.body.append(scrim);
  // tie each field's label to its control, so screen readers announce it (content is added after this returns)
  const link = () => linkLabels(el);
  const mo = new MutationObserver(link);
  mo.observe(el, { childList: true, subtree: true });
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', key, true);
    mo.disconnect();
    scrim.remove();
    opts.onClose?.();
  }
  return { el, body, foot, close };
}

export function confirmDialog(title: string, message: string, okLabel = 'OK', danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    let result = false;
    const d = dialog(title, { onClose: () => resolve(result) });
    d.el.style.width = 'min(440px, 100%)';
    d.body.append(h('p', { style: 'margin:0 0 4px;color:var(--text-2)' }, message));
    d.foot.append(
      h('button', { class: 'btn', onclick: () => d.close() }, 'Cancel'),
      h('button', {
        class: 'btn ' + (danger ? 'danger' : 'primary'),
        onclick: () => {
          result = true;
          d.close();
        },
      }, okLabel),
    );
  });
}
