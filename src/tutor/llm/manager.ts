import { Emitter } from '../../core/events';
import { settings, type BrainId } from '../../core/settings';
import { registerBrain } from '../brains';
import type { TutorBrain } from '../types';
import { WEB_MODELS, createOllamaBrain, createWebLLMBrain, isModelCached } from './brains';

export interface LoadState {
  state: 'idle' | 'loading' | 'ready' | 'error';
  text: string;
  progress?: number;
}

/** Loads AI brains and reports progress to the settings UI and the room. */
class BrainManager extends Emitter<{ state: { id: BrainId; s: LoadState }; ready: BrainId }> {
  states: Record<'webllm' | 'ollama', LoadState> = {
    webllm: { state: 'idle', text: '' },
    ollama: { state: 'idle', text: '' },
  };
  private current: Partial<Record<'webllm' | 'ollama', TutorBrain>> = {};

  private set(id: 'webllm' | 'ollama', s: LoadState) {
    this.states[id] = s;
    this.emit('state', { id, s });
  }

  async loadWebLLM(modelId = settings.get('webllmModel')) {
    const model = WEB_MODELS.find((m) => m.id === modelId) ?? WEB_MODELS[0];
    if (this.states.webllm.state === 'loading') return;
    await this.current.webllm?.dispose?.();
    this.set('webllm', { state: 'loading', text: 'Starting…', progress: 0 });
    const brain = createWebLLMBrain(model);
    try {
      await brain.load!((p) => this.set('webllm', { state: 'loading', text: tidyProgress(p.text), progress: p.progress }));
      this.current.webllm = brain;
      registerBrain('webllm', brain);
      settings.set('webllmModel', model.id);
      this.set('webllm', { state: 'ready', text: `${model.label} is ready` });
      settings.set('brain', 'webllm');
      this.emit('ready', 'webllm');
    } catch (e) {
      this.set('webllm', { state: 'error', text: (e as Error).message || String(e) });
      throw e;
    }
  }

  async connectOllama() {
    this.set('ollama', { state: 'loading', text: 'Connecting…' });
    const brain = createOllamaBrain(settings.get('ollamaUrl'), settings.get('ollamaModel'), settings.get('tutorSeesBoard'));
    try {
      await brain.load!((p) => this.set('ollama', { state: 'loading', text: p.text }));
      this.current.ollama = brain;
      registerBrain('ollama', brain);
      this.set('ollama', { state: 'ready', text: `Connected to ${settings.get('ollamaModel')}` });
      settings.set('brain', 'ollama');
      this.emit('ready', 'ollama');
    } catch (e) {
      const msg = (e as Error).message || String(e);
      this.set('ollama', {
        state: 'error',
        text: /fetch|network|load failed/i.test(msg)
          ? 'Could not reach Ollama. Is it running, and does it allow this website (see the steps below)?'
          : msg,
      });
      throw e;
    }
  }

  /** On start-up, quietly reload the chosen AI brain if that needs no download. */
  async restore() {
    const id = settings.get('brain');
    try {
      if (id === 'webllm' && (await isModelCached(settings.get('webllmModel')))) await this.loadWebLLM();
      else if (id === 'ollama') await this.connectOllama();
      else if (id !== 'demo') settings.set('brain', 'demo');
    } catch {
      settings.set('brain', 'demo');
    }
  }
}

function tidyProgress(t: string) {
  // WebLLM's messages are long and technical; keep the useful part.
  const m = /Fetching param cache\[(\d+)\/(\d+)\]: (\d+)MB fetched\. (\d+)% completed/.exec(t);
  if (m) return `Downloading the model: ${m[3]} MB (${m[4]}%)`;
  if (/Loading model from cache\[(\d+)\/(\d+)\]/.test(t)) return 'Loading the model from this browser’s storage…';
  if (/shader|compil/i.test(t)) return 'Preparing the graphics card…';
  return t.length > 90 ? t.slice(0, 90) + '…' : t;
}

export const brainManager = new BrainManager();
