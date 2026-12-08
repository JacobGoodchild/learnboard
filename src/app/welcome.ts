import { Mic, PenLine, Sigma, Sparkles } from 'lucide';
import { h, icon } from '../ui/dom';
import { dialog } from '../ui/overlays';

const KEY = 'lb.welcomed';

/** A short, one-time welcome for first visits. */
export function maybeWelcome(start: { demo: () => void; settings: () => void }) {
  if (localStorage.getItem(KEY)) return;
  localStorage.setItem(KEY, '1');
  const d = dialog('Welcome to learnboard');
  d.el.style.width = 'min(520px, 100%)';
  const tip = (ico: any, title: string, text: string) =>
    h('div', { style: 'display:flex;gap:12px;align-items:flex-start;padding:8px 0' },
      h('span', { class: 'brand-mark', style: 'flex:none;width:34px;height:34px' }, icon(ico, 18)),
      h('div', null, h('div', { style: 'font-weight:650;font-size:14.5px' }, title), h('div', { style: 'font-size:13.5px;color:var(--text-2);line-height:1.45' }, text)));
  d.body.append(
    h('p', { style: 'margin:0 0 6px;color:var(--text-2);font-size:14px' }, 'A tutoring room with a big whiteboard. Everything runs in your browser and is saved on this device.'),
    tip(PenLine, 'Write and draw', 'Use the pen (P). Draw a rough circle, line or box and hold the pen still for a moment to make it neat.'),
    tip(Sigma, 'Maths in a flash', `Press M to type LaTeX, or write it by hand, select it and press “To maths”. Formulas, graphs (G) and animations are on the left.`),
    tip(Mic, 'Talk to the tutor', 'Hold Q or the Talk button to speak, or type in the chat. Press ? to see every shortcut.'),
    tip(Sparkles, 'Choose a tutor brain', 'The demo tutor runs a short scripted lesson. For a real AI tutor (free, on your own device) open Settings → Tutor.'),
  );
  d.foot.append(
    h('button', { class: 'btn', onclick: () => { d.close(); start.settings(); } }, 'Set up an AI tutor'),
    h('button', { class: 'btn primary', onclick: () => { d.close(); start.demo(); } }, 'Start the demo lesson'),
  );
}
