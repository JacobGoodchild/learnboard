import { Mic, PenLine, Sigma, Sparkles } from 'lucide';
import { h, icon } from '../ui/dom';
import { dialog } from '../ui/overlays';

const KEY = 'lb.welcomed';

export function isFirstVisit() {
  return !localStorage.getItem(KEY);
}

/**
 * A short, one-time welcome for first visits. `closed` runs when it is dismissed any way other
 * than starting the demo lesson.
 */
export function showWelcome(start: { demo: () => void; settings: () => void; closed: () => void }) {
  localStorage.setItem(KEY, '1');
  let choice: 'demo' | 'settings' | null = null;
  const d = dialog('Welcome to learnboard', {
    onClose: () => {
      if (choice === 'demo') start.demo();
      else {
        start.closed();
        if (choice === 'settings') start.settings();
      }
    },
  });
  d.el.style.width = 'min(520px, 100%)';
  const tip = (ico: any, title: string, text: string) =>
    h('div', { style: 'display:flex;gap:12px;align-items:flex-start;padding:8px 0' },
      h('span', { class: 'brand-mark', style: 'flex:none;width:34px;height:34px' }, icon(ico, 18)),
      h('div', null, h('div', { style: 'font-weight:650;font-size:14.5px' }, title), h('div', { style: 'font-size:13.5px;color:var(--text-2);line-height:1.45' }, text)));
  // phones and tablets without a keyboard get touch wording, not key shortcuts
  const touch = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
  d.body.append(
    h('p', { style: 'margin:0 0 6px;color:var(--text-2);font-size:14px' }, 'A tutoring room with a big whiteboard. Everything runs in your browser and is saved on this device.'),
    tip(PenLine, 'Write and draw', touch
      ? 'Pick the pen and write with your finger or a stylus. Draw a rough circle, line or box and hold still for a moment to make it neat.'
      : 'Use the pen (P). Draw a rough circle, line or box and hold the pen still for a moment to make it neat.'),
    tip(Sigma, 'Maths in a flash', touch
      ? 'Tap Σ to type LaTeX, or turn on “Instant maths” in the pen’s toolbar and your handwriting becomes typed maths when you pause. Formulas, graphs and animations are in the tool bar.'
      : 'Press M to type LaTeX, or turn on “Instant maths” in the pen’s toolbar and your handwriting becomes typed maths when you pause. Formulas, graphs (G) and animations are on the left.'),
    tip(Mic, 'Talk to the tutor', touch
      ? 'Hold the Talk button and speak, maths too: “x squared minus four equals zero” is written properly. Say “write …” to put it on the board, or “undo”, “new page”.'
      : 'Hold Q or the Talk button and speak, maths too: “x squared minus four equals zero” is written properly. Say “write …” to put it on the board, or “undo”, “new page”. The keyboard button at the top lists everything.'),
    tip(Sparkles, 'Choose a tutor brain', 'The demo tutor runs a short lesson and sets practice questions it can mark. For a real AI tutor (free, on your own device) open Settings → Tutor.'),
  );
  d.foot.append(
    h('button', { class: 'btn', onclick: () => { choice = 'settings'; d.close(); } }, 'Set up an AI tutor'),
    h('button', { class: 'btn primary', onclick: () => { choice = 'demo'; d.close(); } }, 'Start the demo lesson'),
  );
}
