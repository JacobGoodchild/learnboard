import { ChevronDown, ChevronUp, Mic, MicOff, Sparkles, UserRound, Video, VideoOff } from 'lucide';
import { richText } from '../math/tex';
import { h, icon, clear } from './dom';

/* ---------------- Video tiles ---------------- */

export class Tiles {
  el: HTMLElement;
  private you: HTMLElement;
  private tutor: HTMLElement;
  private youMic: HTMLElement;
  private youLevel: HTMLElement;
  private tutorStatus: HTMLElement;
  private camBtn: HTMLButtonElement;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  /** Told when the camera can't be started, with a plain-English reason. */
  onCameraError: (message: string) => void = () => {};

  constructor() {
    this.camBtn = h('button', {
      class: 'cam-btn',
      'aria-label': 'Turn camera on',
      'data-tip': 'Your camera (only shown here, never sent anywhere)',
      'data-tip-pos': 'left',
      onclick: () => void this.toggleCamera(),
    }, icon(VideoOff, 15)) as HTMLButtonElement;
    this.youMic = h('span', { class: 'mic off' }, icon(MicOff, 11, 2.4));
    this.youLevel = h('div', { class: 'level' });
    this.you = h(
      'div',
      { class: 'tile you', 'aria-label': 'You' },
      h('div', { class: 'avatar' }, icon(UserRound, 28)),
      h('div', { class: 'name' }, this.youMic, 'You'),
      this.youLevel,
      this.camBtn,
    );
    this.tutorStatus = h('div', { class: 'status' });
    this.tutor = h(
      'div',
      { class: 'tile tutor', 'aria-label': 'Tutor' },
      h('div', { class: 'avatar' }, icon(Sparkles, 28)),
      this.tutorStatus,
      h('div', { class: 'name' }, h('span', { class: 'mic' }, icon(Mic, 11, 2.4)), 'Tutor'),
    );
    const toggle = h('button', { class: 'tiles-toggle', 'aria-label': 'Hide video tiles', 'data-tip': 'Hide tiles', 'data-tip-pos': 'bottom' }, icon(ChevronUp, 16));
    this.el = h('div', { class: 'tiles' }, this.tutor, this.you, toggle);
    let state = 0; // 0 full, 1 small, 2 hidden
    toggle.onclick = () => {
      state = (state + 1) % 3;
      this.el.classList.toggle('minimised', state === 1);
      this.el.classList.toggle('hidden', state === 2);
      clear(toggle);
      toggle.append(icon(state === 2 ? ChevronDown : ChevronUp, 16));
      toggle.setAttribute('data-tip', state === 0 ? 'Make tiles smaller' : state === 1 ? 'Hide tiles' : 'Show tiles');
    };
    toggle.setAttribute('data-tip', 'Make tiles smaller');
  }

  get cameraOn() {
    return !!this.stream;
  }

  async toggleCamera() {
    if (this.stream) return this.stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      this.onCameraError("This browser can't use a camera here.");
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 400 }, facingMode: 'user' }, audio: false });
    } catch (e) {
      const name = (e as DOMException).name;
      this.onCameraError(
        name === 'NotAllowedError'
          ? 'The camera is blocked. Allow it in the address bar if you want to see yourself.'
          : name === 'NotFoundError'
            ? "No camera was found."
            : "The camera couldn't be started. Another app might be using it.",
      );
      return;
    }
    this.video = h('video', { class: 'cam', autoplay: true, muted: true, playsinline: true, 'aria-hidden': 'true' }) as HTMLVideoElement;
    this.video.muted = true;
    this.video.srcObject = this.stream;
    this.you.prepend(this.video);
    this.you.classList.add('has-video');
    this.stream.getVideoTracks()[0]?.addEventListener('ended', () => this.stopCamera());
    this.setCamButton(true);
  }

  stopCamera() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video?.remove();
    this.video = null;
    this.you.classList.remove('has-video');
    this.setCamButton(false);
  }

  private setCamButton(on: boolean) {
    clear(this.camBtn);
    this.camBtn.append(icon(on ? Video : VideoOff, 15));
    this.camBtn.setAttribute('aria-label', on ? 'Turn camera off' : 'Turn camera on');
    this.camBtn.classList.toggle('on', on);
  }

  setMic(on: boolean) {
    clear(this.youMic);
    this.youMic.className = 'mic' + (on ? '' : ' off');
    this.youMic.append(icon(on ? Mic : MicOff, 11, 2.4));
  }

  setUserSpeaking(on: boolean) {
    this.you.classList.toggle('speaking', on);
  }

  setLevel(v: number) {
    this.youLevel.style.transform = `scaleX(${Math.min(1, v)})`;
  }

  private thinkTimer = 0;

  setTutorState(state: 'idle' | 'thinking' | 'speaking', label?: string) {
    this.tutor.classList.toggle('speaking', state === 'speaking');
    this.tutor.classList.toggle('thinking', state === 'thinking');
    this.tutorStatus.textContent = label ?? (state === 'thinking' ? 'Thinking…' : '');
    this.tutorStatus.classList.toggle('show', !!this.tutorStatus.textContent);
    // a slow computer can take a while: count the seconds so it doesn't look frozen
    clearInterval(this.thinkTimer);
    if (state === 'thinking' && !label) {
      const start = Date.now();
      this.thinkTimer = window.setInterval(() => {
        const s = Math.round((Date.now() - start) / 1000);
        if (s >= 4) this.tutorStatus.textContent = s < 20 ? `Thinking… ${s}s` : `Still thinking… ${s}s`;
      }, 1000);
    }
  }
}

/* ---------------- Live captions ---------------- */

export class Captions {
  el = h('div', { class: 'captions', 'aria-live': 'polite' });
  enabled = true;
  private lines = new Map<string, { el: HTMLElement; timer?: ReturnType<typeof setTimeout> }>();

  /** Show/replace a caption line for a speaker. */
  show(who: 'user' | 'tutor', text: string, opts: { interim?: boolean; holdMs?: number } = {}) {
    if (!this.enabled || !text.trim()) return;
    let line = this.lines.get(who);
    if (!line) {
      line = { el: h('div', { class: 'caption ' + who }) };
      this.lines.set(who, line);
      // tutor caption sits above the user's
      if (who === 'tutor') this.el.prepend(line.el);
      else this.el.append(line.el);
    }
    line.el.classList.toggle('interim', !!opts.interim);
    line.el.innerHTML = `<span class="who">${who === 'user' ? 'You' : 'Tutor'}</span>` + richText(trimCaption(text));
    clearTimeout(line.timer);
    line.timer = setTimeout(() => this.hide(who), opts.holdMs ?? (opts.interim ? 6000 : 4500));
  }

  hide(who: 'user' | 'tutor') {
    const line = this.lines.get(who);
    if (!line) return;
    line.el.remove();
    this.lines.delete(who);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) for (const k of [...this.lines.keys()]) this.hide(k as 'user' | 'tutor');
  }
}

/** Keep captions to the last ~2 lines of text. */
function trimCaption(text: string) {
  const max = 180;
  if (text.length <= max) return text;
  // cut at a word boundary but never inside $...$
  let cut = text.length - max;
  const dollars = (text.slice(0, cut).match(/\$/g) || []).length;
  if (dollars % 2 === 1) cut = text.indexOf('$', cut) + 1;
  const sp = text.indexOf(' ', cut);
  return '…' + text.slice(sp > 0 ? sp : cut);
}
