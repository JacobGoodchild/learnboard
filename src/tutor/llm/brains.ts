import type { TutorBrain, TutorInput, TutorStep, ChatTurn } from '../types';
import { ReplyParser, buildMessages } from './protocol';

/* ================================================================== */
/* In-browser model (WebLLM, runs on the graphics card via WebGPU)     */
/* ================================================================== */

export interface WebModel {
  id: string;
  /** Fallback for GPUs without 16-bit float support. */
  id32: string;
  label: string;
  sizeGB: number;
  licence: string;
  note: string;
  /** Qwen3 models can "think"; we switch that off for snappy replies. */
  thinking?: boolean;
}

export const WEB_MODELS: WebModel[] = [
  { id: 'Qwen3-1.7B-q4f16_1-MLC', id32: 'Qwen3-1.7B-q4f32_1-MLC', label: 'Qwen3 1.7B', sizeGB: 1.0, licence: 'Apache 2.0', note: 'Recommended: a good balance of speed and sense.', thinking: true },
  { id: 'Qwen3-4B-q4f16_1-MLC', id32: 'Qwen3-4B-q4f32_1-MLC', label: 'Qwen3 4B', sizeGB: 2.3, licence: 'Apache 2.0', note: 'Smarter but slower. Needs a decent graphics card.', thinking: true },
  { id: 'Phi-3.5-mini-instruct-q4f16_1-MLC', id32: 'Phi-3.5-mini-instruct-q4f32_1-MLC', label: 'Phi-3.5 mini', sizeGB: 2.2, licence: 'MIT', note: 'Microsoft’s small model; decent at explanations.' },
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', id32: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC', label: 'Qwen2.5 1.5B', sizeGB: 0.9, licence: 'Apache 2.0', note: 'Small and quick.' },
  { id: 'Qwen3-0.6B-q4f16_1-MLC', id32: 'Qwen3-0.6B-q4f32_1-MLC', label: 'Qwen3 0.6B', sizeGB: 0.35, licence: 'Apache 2.0', note: 'Tiny and fast, but often confused. For trying things out.', thinking: true },
];

export async function webGpuStatus(): Promise<{ ok: boolean; f16: boolean; reason?: string }> {
  const gpu = (navigator as any).gpu;
  if (!gpu) return { ok: false, f16: false, reason: 'This browser has no WebGPU. Use a recent Chrome or Edge on a laptop or desktop.' };
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { ok: false, f16: false, reason: 'No suitable graphics card was found for WebGPU.' };
    return { ok: true, f16: adapter.features.has('shader-f16') };
  } catch (e) {
    return { ok: false, f16: false, reason: String(e) };
  }
}

export async function isModelCached(id: string): Promise<boolean> {
  try {
    const webllm = await import('@mlc-ai/web-llm');
    return await webllm.hasModelInCache(id);
  } catch {
    return false;
  }
}

export async function deleteModel(id: string) {
  const webllm = await import('@mlc-ai/web-llm');
  await webllm.deleteModelAllInfoInCache(id);
}

async function* streamToSteps(chunks: AsyncIterable<string>, signal: AbortSignal): AsyncGenerator<TutorStep> {
  const parser = new ReplyParser();
  for await (const c of chunks) {
    if (signal.aborted) return;
    for (const s of parser.push(c)) yield s;
  }
  for (const s of parser.end()) yield s;
}

export function createWebLLMBrain(model: WebModel): TutorBrain & { modelId: string } {
  let engine: any = null;
  let modelId = model.id;
  let busy: Promise<unknown> = Promise.resolve();

  const chat = async function* (input: TutorInput): AsyncGenerator<TutorStep> {
    // one generation at a time: wait for the previous turn to be interrupted
    await busy.catch(() => {});
    if (!engine) throw new Error('the AI model has stopped. Reload the page, or choose it again in Settings → Tutor.');
    const messages = buildMessages(input.text, input.history, input.board);
    let release!: () => void;
    busy = new Promise<void>((r) => (release = r));
    try {
      const stream = await engine.chat.completions.create({
        messages,
        stream: true,
        temperature: 0.6,
        top_p: 0.9,
        max_tokens: 420,
        ...(model.thinking ? { extra_body: { enable_thinking: false } } : {}),
      });
      const onAbort = () => engine.interruptGenerate();
      input.signal.addEventListener('abort', onAbort);
      async function* text() {
        for await (const chunk of stream) {
          const t = chunk.choices?.[0]?.delta?.content;
          if (t) yield t as string;
        }
      }
      try {
        yield* streamToSteps(text(), input.signal);
      } catch (e) {
        const msg = (e as Error)?.message || String(e);
        if (/GPU|device|Instance|mapAsync|lost/i.test(msg)) {
          engine = null;
          throw new Error('your graphics card stopped the AI model (it may have run out of memory). Reload the page, or pick a smaller model in Settings → Tutor.');
        }
        throw e;
      }
      input.signal.removeEventListener('abort', onAbort);
    } finally {
      release();
    }
  };

  return {
    id: 'webllm',
    name: `AI tutor · ${model.label} (in your browser)`,
    get modelId() {
      return modelId;
    },
    async load(progress) {
      const status = await webGpuStatus();
      if (!status.ok) throw new Error(status.reason);
      modelId = status.f16 ? model.id : model.id32;
      const webllm = await import('@mlc-ai/web-llm');
      const worker = new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' });
      engine = await webllm.CreateWebWorkerMLCEngine(worker, modelId, {
        initProgressCallback: (r: { text: string; progress: number }) => progress({ text: r.text, progress: r.progress }),
      });
    },
    greet: (input) => chat(input),
    respond: (input) => chat(input),
    async summarise(history: ChatTurn[]) {
      if (!engine || !history.length) return '';
      const transcript = history.slice(-30).map((t) => `${t.role === 'tutor' ? 'Tutor' : 'Student'}: ${t.text}`).join('\n');
      const r = await engine.chat.completions.create({
        messages: [
          { role: 'system', content: 'You write short, friendly lesson summaries for a student. Plain sentences, no lists or headings, under 80 words.' },
          { role: 'user', content: `Summarise this lesson: what we covered and one thing to practise next.\n\n${transcript}` },
        ],
        max_tokens: 200,
        temperature: 0.4,
        ...(model.thinking ? { extra_body: { enable_thinking: false } } : {}),
      });
      return r.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/g, '').trim() ?? '';
    },
    async dispose() {
      await engine?.unload?.();
      engine = null;
    },
  };
}

/* ================================================================== */
/* A model the student runs on their own computer with Ollama          */
/* ================================================================== */

export async function ollamaModels(url: string): Promise<string[]> {
  let r: Response;
  try {
    r = await fetch(url.replace(/\/$/, '') + '/api/tags');
  } catch {
    // the browser hides the reason: either Ollama isn't running or it is refusing this website
    throw new Error(
      `couldn't reach Ollama at ${url}. Check it's running, and that it allows this site ` +
        `(set OLLAMA_ORIGINS to ${location.origin}, then restart Ollama). If the browser asked about ` +
        `devices on your local network, allow it (the site settings by the address bar can change this).`,
    );
  }
  if (!r.ok) throw new Error(`Ollama answered ${r.status}`);
  const j = await r.json();
  return (j.models ?? []).map((m: { name: string }) => m.name);
}

/** How long Ollama keeps the model in memory after the last question (its own default is 5 minutes). */
const KEEP = '30m';

export function createOllamaBrain(url: string, model: string, sendPicture: boolean): TutorBrain {
  const base = url.replace(/\/$/, '');
  const chat = async function* (input: TutorInput): AsyncGenerator<TutorStep> {
    const messages: any[] = buildMessages(input.text, input.history, input.board);
    if (sendPicture) {
      const png = await input.snapshot();
      if (png) messages[messages.length - 1].images = [png.replace(/^data:image\/\w+;base64,/, '')];
    }
    const send = (think: boolean) =>
      fetch(base + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // keep_alive: stay loaded for the lesson, so it isn't reloaded between questions
        body: JSON.stringify({ model, messages, stream: true, keep_alive: KEEP, ...(think ? { think: false } : {}), options: { temperature: 0.6, num_predict: 500 } }),
        signal: input.signal,
      });
    let r = await send(true);
    // some models and older Ollama versions don't know the "think" switch: ask again without it
    if (r.status === 400) {
      const why = await r.clone().text().catch(() => '');
      if (/think/i.test(why)) r = await send(false);
    }
    if (!r.ok || !r.body) throw new Error(`Ollama answered ${r.status}: ${await r.text().catch(() => '')}`);
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    async function* text() {
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const j = JSON.parse(line);
          if (j.error) throw new Error(j.error);
          if (j.message?.thinking) thought = true;
          const t = j.message?.content;
          if (t) {
            got = true;
            yield t as string;
          }
        }
      }
    }
    let got = false;
    let thought = false;
    yield* streamToSteps(text(), input.signal);
    if (!got && !input.signal.aborted) {
      // a "thinking" model spent its whole allowance thinking: say which version to use instead
      const plain = /instruct/.test(model) ? null : model.replace(/(:[\w.]+?)?(-thinking)?$/, (_m, tag?: string) => `${tag ?? ':latest'}-instruct`.replace(':latest-instruct', ':4b-instruct'));
      yield {
        say: thought && plain
          ? `Sorry, I ran out of time thinking before I could answer. This model always thinks first, which is slow on a computer without a graphics card. The version that answers straight away is ${plain}: run "ollama pull ${plain}", then put that name in Settings → Tutor.`
          : "Sorry, I didn't manage an answer that time. Could you ask again, maybe a bit more simply?",
      };
    }
  };
  /** Load the model and read the (unchanging) instructions now, so the first question is quick. */
  const warmUp = () =>
    fetch(base + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: buildMessages('', [], { page: 1, pageCount: 1, items: [], view: { x: 0, y: 0, w: 0, h: 0 } }).slice(0, 1), stream: false, keep_alive: KEEP, think: false, options: { num_predict: 1 } }),
    }).catch(() => {});
  return {
    id: 'ollama',
    name: `AI tutor · ${model} (Ollama on this computer)`,
    async load(progress) {
      progress({ text: 'Connecting to Ollama…' });
      const models = await ollamaModels(base);
      if (!models.some((m) => m === model || m.split(':')[0] === model.split(':')[0])) {
        throw new Error(`Ollama is running but doesn't have “${model}”. Run: ollama pull ${model}`);
      }
      void warmUp(); // in the background: the room opens straight away
    },
    greet: (input) => chat(input),
    respond: (input) => chat(input),
    async summarise(history) {
      const transcript = history.slice(-30).map((t) => `${t.role === 'tutor' ? 'Tutor' : 'Student'}: ${t.text}`).join('\n');
      const r = await fetch(base + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          think: false,
          messages: [
            { role: 'system', content: 'You write short, friendly lesson summaries for a student. Plain sentences, no lists, under 80 words.' },
            { role: 'user', content: `Summarise this lesson: what we covered and one thing to practise next.\n\n${transcript}` },
          ],
        }),
      });
      const j = await r.json();
      return (j.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    },
  };
}
