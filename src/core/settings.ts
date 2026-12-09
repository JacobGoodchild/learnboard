import { Emitter } from './events';

export type ThemeSetting = 'system' | 'light' | 'dark';
export type BrainId = 'demo' | 'webllm' | 'ollama';

export interface Settings {
  theme: ThemeSetting;
  /** Board paper follows the app theme unless set. */
  paper: 'auto' | 'light' | 'dark';
  defaultBackground: 'plain' | 'squares' | 'dots' | 'graph';
  fingerDraws: boolean;
  snapShapes: boolean;
  /** Turn the student's handwriting into typed maths after a pause. */
  autoMath: boolean;
  captions: boolean;
  // Voice
  ttsEnabled: boolean;
  ttsEngine: 'browser' | 'kokoro';
  ttsVoice: string;
  kokoroVoice: string;
  ttsRate: number;
  sttEngine: 'browser' | 'whisper';
  sttLang: string;
  handsFree: boolean;
  // Tutor brain
  brain: BrainId;
  webllmModel: string;
  ollamaUrl: string;
  ollamaModel: string;
  tutorSeesBoard: boolean;
  /** Read the student's handwriting (on this device) and tell the tutor what it says. */
  tutorReadsInk: boolean;
  /** Move the view to whatever the tutor is writing. */
  followTutor: boolean;
}

const DEFAULTS: Settings = {
  theme: 'system',
  paper: 'auto',
  defaultBackground: 'squares',
  fingerDraws: true,
  snapShapes: true,
  autoMath: false,
  captions: true,
  ttsEnabled: true,
  ttsEngine: 'browser',
  ttsVoice: '',
  kokoroVoice: 'bf_emma',
  ttsRate: 1,
  sttEngine: 'browser',
  sttLang: 'en-GB',
  handsFree: false,
  brain: 'demo',
  webllmModel: 'Qwen3-1.7B-q4f16_1-MLC',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'qwen2.5:7b',
  tutorSeesBoard: false,
  tutorReadsInk: true,
  followTutor: true,
};

const KEY = 'lb.settings';

class SettingsStore extends Emitter<{ change: { key: keyof Settings; settings: Settings } }> {
  values: Settings;

  constructor() {
    super();
    let saved: Partial<Settings> = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    } catch {
      /* ignore */
    }
    this.values = { ...DEFAULTS, ...saved };
  }

  get<K extends keyof Settings>(key: K): Settings[K] {
    return this.values[key];
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]) {
    if (this.values[key] === value) return;
    this.values[key] = value;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.values));
    } catch {
      /* storage may be full or blocked */
    }
    this.emit('change', { key, settings: this.values });
  }
}

export const settings = new SettingsStore();

export function resolvedTheme(): 'light' | 'dark' {
  const t = settings.get('theme');
  if (t === 'system') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return t;
}

export function resolvedPaper(): 'light' | 'dark' {
  const p = settings.get('paper');
  return p === 'auto' ? resolvedTheme() : p;
}
