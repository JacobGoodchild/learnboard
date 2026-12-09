import { settings, type Settings } from '../core/settings';
import { h, clear, append } from '../ui/dom';
import { confirmDialog, dialog, toast } from '../ui/overlays';
import { WHISPER_SIZE_MB, deleteWhisper, isWhisperCached, loadWhisper } from '../voice/whisper';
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
  d.foot.append(
    h('span', { class: 'hint' }, 'Settings are saved in this browser only. ',
      h('a', { href: './third-party-licences.txt', target: '_blank', rel: 'noopener' }, 'Open-source licences')),
    h('button', { class: 'btn primary', onclick: () => d.close() }, 'Done'),
  );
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
    check('snapShapes', 'Tidy up shapes', 'Draw a line, circle, triangle or box with the pen and keep the pen still for a moment at the end: it turns into a neat shape.'),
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
  const rateOut = h('output', { style: 'font-weight:600;flex:none' }, settings.get('ttsRate').toFixed(2) + '×');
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
    sttChoice(),
  );
}

/** Choose between the browser's speech recognition and the private on-device one. */
function sttChoice() {
  const wrap = h('div');
  const render = async () => {
    clear(wrap);
    const engine = settings.get('sttEngine');
    const cached = await isWhisperCached();
    const status = h('div', { class: 'help', style: 'min-height:18px' });
    const option = (value: 'browser' | 'whisper', title: string, desc: string, extra?: HTMLElement | null) =>
      h('label', { class: 'check', style: `border:1.5px solid ${engine === value ? 'var(--accent)' : 'var(--border)'};border-radius:10px;padding:10px 12px;margin-bottom:8px` },
        h('input', {
          type: 'radio', name: 'stt', checked: engine === value,
          onchange: async () => {
            if (value === 'whisper' && !(await isWhisperCached())) {
              const ok = await confirmDialog('Download private speech recognition?',
                `This downloads a speech-recognition model (Whisper, about ${WHISPER_SIZE_MB} MB, once). After that your voice is turned into text on this device and never leaves it. English only.`,
                `Download ${WHISPER_SIZE_MB} MB`);
              if (!ok) return render();
              settings.set('sttEngine', 'whisper');
              render();
              try {
                await loadWhisper((text) => {
                  const el = document.getElementById('stt-status');
                  if (el) el.textContent = text;
                });
                toast('Private speech recognition is ready');
              } catch (e) {
                toast(`Download failed: ${(e as Error).message}`);
                settings.set('sttEngine', 'browser');
              }
              render();
              return;
            }
            settings.set('sttEngine', value);
            render();
          },
        }),
        h('span', null, h('strong', null, title), h('span', { class: 'help' }, desc), extra));
    status.id = 'stt-status';
    append(wrap, [
      option('browser', 'Browser speech recognition', Listener.supported
        ? 'Fast and accurate. In Chrome and Edge your voice is sent to Google or Microsoft to be turned into text (free, no account or key).'
        : 'Not available in this browser. Use Chrome or Edge, or the private option below.'),
      engine === 'browser' ? select('sttLang', 'Language and accent', [
        ['en-GB', 'English (UK)'],
        ['en-US', 'English (US)'],
        ['en-IE', 'English (Ireland)'],
        ['en-AU', 'English (Australia)'],
        ['en-IN', 'English (India)'],
      ]) : null,
      option('whisper', 'Private, on this device',
        `Uses the open Whisper model (MIT licence), downloaded once (about ${WHISPER_SIZE_MB} MB). Nothing you say leaves your device. English only, and a second or two slower.`,
        cached ? h('button', {
          class: 'btn', style: 'margin-top:8px', onclick: async (e: Event) => {
            e.preventDefault();
            await deleteWhisper();
            if (settings.get('sttEngine') === 'whisper') settings.set('sttEngine', 'browser');
            toast('Removed the speech model from this device');
            render();
          },
        }, 'Remove download') : null),
      status,
      h('div', { class: 'help' }, 'Nothing is ever sent anywhere by learnboard itself.'),
    ]);
  };
  render();
  return wrap;
}
