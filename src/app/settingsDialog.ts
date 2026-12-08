import { settings, type Settings } from '../core/settings';
import { h, clear } from '../ui/dom';
import { dialog } from '../ui/overlays';
import { BrowserVoice, Listener } from '../voice/speech';
import type { Room } from './room';
import { tutorSettingsSection } from './tutorSettings';

type Tab = 'General' | 'Voice' | 'Tutor';
let lastTab: Tab = 'General';

function check<K extends keyof Settings>(key: K, label: string, help?: string) {
  return h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: !!settings.get(key), onchange: (e: Event) => settings.set(key, (e.target as HTMLInputElement).checked as Settings[K]) }),
    h('span', null, label, help && h('span', { class: 'help' }, help)));
}

function select<K extends keyof Settings>(key: K, label: string, options: [string, string][], help?: string) {
  const sel = h('select', { class: 'input', onchange: () => settings.set(key, sel.value as Settings[K]) },
    options.map(([v, l]) => h('option', { value: v, selected: String(settings.get(key)) === v }, l))) as HTMLSelectElement;
  return h('div', { class: 'field' }, h('label', null, label), sel, help && h('div', { class: 'help' }, help));
}

export function openSettings(room: Room, tab?: Tab) {
  const d = dialog('Settings', { wide: true });
  const tabs = h('div', { class: 'seg', role: 'tablist', style: 'margin-bottom:16px' });
  const body = h('div');
  const show = (t: Tab) => {
    lastTab = t;
    clear(tabs);
    for (const name of ['General', 'Voice', 'Tutor'] as Tab[]) {
      tabs.append(h('button', { class: name === t ? 'active' : '', role: 'tab', onclick: () => show(name) }, name));
    }
    clear(body);
    if (t === 'General') general(body);
    else if (t === 'Voice') voice(body, room);
    else tutorSettingsSection(body, room);
  };
  d.body.append(tabs, body);
  d.foot.append(h('span', { class: 'hint' }, 'Settings are saved in this browser only.'), h('button', { class: 'btn primary', onclick: () => d.close() }, 'Done'));
  show(tab ?? lastTab);
}

function general(el: HTMLElement) {
  el.append(
    select('theme', 'Appearance', [
      ['system', 'Match my device'],
      ['light', 'Light'],
      ['dark', 'Dark'],
    ]),
    select('paper', 'Board paper', [
      ['auto', 'Match light / dark mode'],
      ['light', 'Always white'],
      ['dark', 'Always dark (chalkboard)'],
    ]),
    select('defaultBackground', 'Background for new pages', [
      ['plain', 'Plain'],
      ['squares', 'Squared'],
      ['dots', 'Dotted'],
      ['graph', 'Graph paper'],
    ]),
    check('fingerDraws', 'Draw with my finger on touch screens', 'Turn this off if you use a stylus: then fingers move the board and only the pen draws. Once a stylus has been used, fingers pan automatically.'),
    check('captions', 'Show live captions'),
  );
}

function voice(el: HTMLElement, room: Room) {
  const voices = BrowserVoice.voices();
  const voiceSel = h('select', { class: 'input', onchange: () => settings.set('ttsVoice', voiceSel.value) },
    h('option', { value: '' }, 'Automatic (best available)'),
    voices.map((v) => h('option', { value: v.name, selected: settings.get('ttsVoice') === v.name }, `${v.name} (${v.lang})`))) as HTMLSelectElement;
  if (!voices.length && BrowserVoice.supported) {
    speechSynthesis.addEventListener('voiceschanged', () => {
      clear(el);
      voice(el, room);
    }, { once: true });
  }
  const rateOut = h('output', { style: 'font-weight:600' }, settings.get('ttsRate').toFixed(2) + '×');
  const rate = h('input', {
    type: 'range', min: '0.6', max: '1.6', step: '0.05', value: String(settings.get('ttsRate')),
    oninput: () => {
      settings.set('ttsRate', parseFloat(rate.value));
      rateOut.textContent = parseFloat(rate.value).toFixed(2) + '×';
    },
  }) as HTMLInputElement;

  el.append(
    h('h3', { style: 'margin:0 0 10px;font-size:15px' }, 'Tutor’s voice'),
    check('ttsEnabled', 'Read the tutor’s replies out loud'),
    h('div', { class: 'field' }, h('label', null, 'Voice'), voiceSel,
      h('div', { class: 'help' }, 'These are the voices built into your browser and device (free, no download). Voices with “Natural” or “Online” in the name usually sound best; in Edge they’re excellent.')),
    h('div', { class: 'field' }, h('div', { class: 'row', style: 'justify-content:space-between' }, h('label', { class: 'field-label' }, 'Speed'), rateOut), rate),
    h('div', { class: 'row', style: 'gap:8px;margin-bottom:22px' },
      h('button', { class: 'btn', style: 'flex:none', onclick: () => room.speaker.say('Hello! Let’s find the gradient: $\\frac{dy}{dx} = 3x^2 - 2$.') }, 'Play a sample'),
      h('span')),
    h('h3', { style: 'margin:0 0 10px;font-size:15px' }, 'Your voice'),
    select('sttLang', 'Language and accent', [
      ['en-GB', 'English (UK)'],
      ['en-US', 'English (US)'],
      ['en-IE', 'English (Ireland)'],
      ['en-AU', 'English (Australia)'],
      ['en-IN', 'English (India)'],
    ]),
    h('div', { class: 'note' + (Listener.supported ? '' : ' warn') },
      Listener.supported
        ? h('span', null, h('strong', null, 'Privacy: '), 'speech recognition uses your browser’s built-in service. In Chrome and Edge your voice is sent to Google or Microsoft to be turned into text (free, no account or key). Nothing is sent anywhere by Learnboard itself.')
        : h('span', null, h('strong', null, 'This browser has no built-in speech recognition. '), 'Use Chrome or Edge to talk to the tutor, or type in the chat.')),
  );
}
