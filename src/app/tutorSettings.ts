import { settings } from '../core/settings';
import { WEB_MODELS, deleteModel, isModelCached, ollamaModels, webGpuStatus } from '../tutor/llm/brains';
import { brainManager, type LoadState } from '../tutor/llm/manager';
import { h, clear } from '../ui/dom';
import { confirmDialog, toast } from '../ui/overlays';
import type { Room } from './room';

const SITE_ORIGIN = typeof location !== 'undefined' ? location.origin : 'https://jacobgoodchild.github.io';

function card(title: string, active: boolean, desc: string, body: HTMLElement | null, onPick: () => void) {
  return h('div', {
    style: `border:1.5px solid ${active ? 'var(--accent)' : 'var(--border)'};border-radius:12px;padding:14px 16px;margin-bottom:12px;background:${active ? 'var(--accent-soft)' : 'var(--surface)'}`,
  },
    h('label', { class: 'check', style: 'padding:0;cursor:pointer' },
      h('input', { type: 'radio', name: 'brain', checked: active, onchange: onPick }),
      h('span', null, h('strong', { style: 'font-size:15px' }, title), h('span', { class: 'help' }, desc))),
    body && h('div', { style: 'margin:12px 0 0 26px' }, body),
  );
}

function statusLine(s: LoadState) {
  if (s.state === 'idle') return null;
  const color = s.state === 'error' ? 'var(--danger)' : s.state === 'ready' ? 'var(--ok)' : 'var(--text-2)';
  return h('div', { style: 'margin-top:10px' },
    s.state === 'loading' && s.progress !== undefined ? h('div', { class: 'progress', style: 'margin-bottom:6px' }, h('div', { style: { width: `${Math.round(s.progress * 100)}%` } })) : null,
    h('div', { style: `font-size:13.5px;font-weight:550;color:${color}` }, s.text.charAt(0).toUpperCase() + s.text.slice(1)));
}

export function tutorSettingsSection(el: HTMLElement, room: Room) {
  let chosen: 'demo' | 'webllm' | 'ollama' = settings.get('brain');
  const render = () => {
    clear(el);
    el.append(h('p', { style: 'margin:0 0 14px;color:var(--text-2);font-size:14px' },
      'The tutor runs on a “brain”. Everything here is free and needs no account or key. The room works fully with the demo brain; an AI brain makes the tutor actually understand you.'));
    el.append(card('Demo tutor (scripted)', chosen === 'demo', 'No AI. Runs a short scripted lesson so you can try every part of the room.', null, () => {
      chosen = 'demo';
      settings.set('brain', 'demo');
      render();
    }));
    el.append(card('AI tutor in your browser', chosen === 'webllm', 'A small open model downloads once, then runs on your own graphics card. Nothing you type or draw leaves your device.', chosen === 'webllm' ? webllmBody() : null, () => {
      chosen = 'webllm';
      render();
    }));
    el.append(card('AI tutor from Ollama on your computer', chosen === 'ollama', 'Use a model you run yourself with the free Ollama app. Bigger models give better maths.', chosen === 'ollama' ? ollamaBody() : null, () => {
      chosen = 'ollama';
      render();
    }));
    el.append(h('label', { class: 'check', style: 'margin-top:14px' },
      h('input', { type: 'checkbox', checked: settings.get('tutorReadsInk'), onchange: (e: Event) => settings.set('tutorReadsInk', (e.target as HTMLInputElement).checked) }),
      h('span', null, 'Let the tutor read my handwriting',
        h('span', { class: 'help' }, 'Your pen working is turned into maths on this device and passed to the tutor, so it can check it. Uses the handwriting reader (downloaded the first time you press “To maths”).'))));
  };

  const webllmBody = () => {
    const box = h('div');
    const gpu = h('div', { class: 'help', style: 'font-size:13px;margin-bottom:8px' }, 'Checking your graphics card…');
    webGpuStatus().then((s) => {
      gpu.textContent = s.ok ? `✓ WebGPU is available${s.f16 ? '' : ' (using the 32-bit version of models)'}.` : `✗ ${s.reason}`;
      gpu.style.color = s.ok ? 'var(--ok)' : 'var(--danger)';
    });
    const sel = h('select', { class: 'input' },
      WEB_MODELS.map((m) => h('option', { value: m.id, selected: settings.get('webllmModel') === m.id }, `${m.label} — about ${m.sizeGB} GB download (${m.licence})`))) as HTMLSelectElement;
    const note = h('div', { class: 'help', style: 'margin-top:6px' });
    const cachedNote = h('div', { class: 'help', style: 'margin-top:4px' });
    const removeBtn = h('button', { class: 'btn ghost', style: 'display:none', onclick: async () => {
      if (!(await confirmDialog('Remove the downloaded model?', 'It will be deleted from this browser. You can download it again later.', 'Remove', true))) return;
      await deleteModel(sel.value);
      if (settings.get('brain') === 'webllm') settings.set('brain', 'demo');
      toast('Model removed');
      sync();
    } }, 'Remove download');
    const goBtn = h('button', { class: 'btn primary' }) as HTMLButtonElement;
    const sync = async () => {
      const m = WEB_MODELS.find((x) => x.id === sel.value)!;
      note.textContent = m.note;
      const cached = await isModelCached(m.id);
      cachedNote.textContent = cached ? '✓ Already downloaded in this browser.' : '';
      removeBtn.style.display = cached ? '' : 'none';
      const ready = brainManager.states.webllm.state === 'ready' && settings.get('webllmModel') === m.id && settings.get('brain') === 'webllm';
      goBtn.textContent = ready ? 'In use' : cached ? 'Start this tutor' : `Download and start (${m.sizeGB} GB)`;
      goBtn.disabled = ready || brainManager.states.webllm.state === 'loading';
    };
    sel.onchange = sync;
    goBtn.onclick = async () => {
      const m = WEB_MODELS.find((x) => x.id === sel.value)!;
      if (!(await isModelCached(m.id))) {
        const ok = await confirmDialog(
          `Download ${m.label}?`,
          `This downloads about ${m.sizeGB} GB once (from Hugging Face) and stores it in this browser. Use Wi-Fi. After that it starts in seconds and works offline. Small models make maths mistakes, so check what it says.`,
          'Download',
        );
        if (!ok) return;
      }
      brainManager.loadWebLLM(m.id).catch(() => {});
      sync();
    };
    const status = h('div');
    const off = brainManager.on('state', ({ id, s }) => {
      if (id !== 'webllm') return;
      if (!box.isConnected) return off();
      clear(status);
      const line = statusLine(s);
      if (line) status.append(line);
      sync();
    });
    const line = statusLine(brainManager.states.webllm);
    if (line) status.append(line);
    sync();
    box.append(gpu, h('div', { class: 'field', style: 'margin-bottom:0' }, h('label', null, 'Model'), sel, note, cachedNote),
      h('div', { class: 'row', style: 'gap:8px;margin-top:10px;justify-content:flex-start' }, h('span', { style: 'flex:none' }, goBtn), h('span', { style: 'flex:none' }, removeBtn)), status);
    return box;
  };

  const ollamaBody = () => {
    const box = h('div');
    const url = h('input', { class: 'input', value: settings.get('ollamaUrl'), onchange: () => settings.set('ollamaUrl', url.value.trim()) }) as HTMLInputElement;
    const model = h('input', { class: 'input', value: settings.get('ollamaModel'), list: 'ollama-models', onchange: () => settings.set('ollamaModel', model.value.trim()) }) as HTMLInputElement;
    const list = h('datalist', { id: 'ollama-models' });
    ollamaModels(settings.get('ollamaUrl')).then((ms) => ms.forEach((m) => list.append(h('option', { value: m })))).catch(() => {});
    const status = h('div');
    const off = brainManager.on('state', ({ id, s }) => {
      if (id !== 'ollama') return;
      if (!box.isConnected) return off();
      clear(status);
      const line = statusLine(s);
      if (line) status.append(line);
    });
    const line = statusLine(brainManager.states.ollama);
    if (line) status.append(line);
    const pic = h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: settings.get('tutorSeesBoard'), onchange: (e: Event) => settings.set('tutorSeesBoard', (e.target as HTMLInputElement).checked) }),
      h('span', null, 'Let the tutor see a picture of the board', h('span', { class: 'help' }, 'Only for models that understand images (for example qwen2.5vl or gemma3). Then it can read your handwriting too.')));
    const steps = h('ol', { style: 'margin:8px 0 0;padding-left:20px;font-size:13.5px;line-height:1.6;color:var(--text-2)' },
      h('li', null, 'Install Ollama from ollama.com (free).'),
      h('li', null, 'In a terminal, get a model: ', h('code', null, 'ollama pull qwen2.5:7b')),
      h('li', null, 'Let this website talk to Ollama by setting OLLAMA_ORIGINS to ', h('code', null, SITE_ORIGIN), ', then restart Ollama. On a Mac: ', h('code', null, `launchctl setenv OLLAMA_ORIGINS "${SITE_ORIGIN}"`), '. On Windows: add it under “Edit environment variables for your account”.'),
      h('li', null, 'Press Connect. If your browser asks to let this site use devices on your local network, choose Allow: that is how it reaches Ollama on your computer.'),
      h('li', null, 'Safari may refuse to reach Ollama from a website. If so, use Chrome, Edge or Firefox.'));
    box.append(
      h('div', { class: 'row', style: 'gap:10px' },
        h('div', { class: 'field', style: 'margin:0' }, h('label', null, 'Ollama address'), url),
        h('div', { class: 'field', style: 'margin:0' }, h('label', null, 'Model'), model, list)),
      pic,
      h('button', { class: 'btn primary', style: 'margin-top:6px', onclick: () => {
        settings.set('ollamaUrl', url.value.trim());
        settings.set('ollamaModel', model.value.trim());
        brainManager.connectOllama().catch(() => {});
      } }, 'Connect'),
      status,
      h('details', { style: 'margin-top:10px' }, h('summary', { style: 'cursor:pointer;font-weight:600;font-size:13.5px' }, 'How to set up Ollama'), steps),
    );
    return box;
  };

  render();
  void room;
}
