import { Send, Sparkles, UserRound, Volume2, X } from 'lucide';
import type { ChatMessage } from '../lesson/lesson';
import { richText } from '../math/tex';
import { h, icon, clear } from './dom';

export class ChatPanel {
  el: HTMLElement;
  private log: HTMLElement;
  private stick = true;
  private input: HTMLTextAreaElement;
  private suggestions: HTMLElement;
  open = false;
  onSend: (text: string) => void = () => {};
  onSpeak: (text: string) => void = () => {};
  onToggle: (open: boolean) => void = () => {};

  constructor() {
    this.log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite' });
    // Stay pinned to the newest message while it grows or the panel shrinks (suggestion chips,
    // maths finishing rendering), unless the student has scrolled up to read something.
    this.log.addEventListener('scroll', () => {
      this.stick = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 48;
    }, { passive: true });
    const pin = () => { if (this.stick) this.log.scrollTop = this.log.scrollHeight; };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(pin).observe(this.log);
    new MutationObserver(pin).observe(this.log, { childList: true, subtree: true, characterData: true });
    this.input = h('textarea', {
      rows: 1,
      placeholder: 'Message the tutor…',
      'aria-label': 'Message',
      onkeydown: (e: KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.submit();
        }
      },
      oninput: () => this.autosize(),
    }) as HTMLTextAreaElement;
    this.suggestions = h('div', { class: 'chat-suggestions' });
    this.el = h(
      'aside',
      { class: 'chat closed', 'aria-label': 'Chat and transcript' },
      h('div', { class: 'chat-head' }, h('h2', null, 'Chat & transcript'), h('button', { class: 'icon-btn', 'aria-label': 'Close chat', onclick: () => this.setOpen(false) }, icon(X, 19))),
      this.log,
      this.suggestions,
      h('div', { class: 'chat-input' }, this.input, h('button', { class: 'btn primary', style: 'height:40px;width:44px;padding:0', 'aria-label': 'Send', onclick: () => this.submit() }, icon(Send, 18))),
    );
    this.render([]);
  }

  private autosize() {
    this.input.style.height = 'auto';
    this.input.style.height = Math.min(140, this.input.scrollHeight + 2) + 'px';
  }

  private submit() {
    const text = this.input.value.trim();
    if (!text) return;
    this.input.value = '';
    this.autosize();
    this.onSend(text);
  }

  setOpen(open: boolean, focus = true) {
    this.open = open;
    this.el.classList.toggle('closed', !open);
    if (open && focus) setTimeout(() => this.input.focus(), 50);
    this.onToggle(open);
  }

  setSuggestions(list: string[]) {
    clear(this.suggestions);
    for (const s of list) this.suggestions.append(h('button', { class: 'chip', onclick: () => this.onSend(s) }, s));
  }

  /** Put a chip first, unless it's there already (e.g. "Check my answer" after writing one). */
  addSuggestion(s: string) {
    if ([...this.suggestions.children].some((c) => c.textContent === s)) return;
    this.suggestions.prepend(h('button', { class: 'chip', onclick: () => this.onSend(s) }, s));
  }

  render(messages: ChatMessage[]) {
    clear(this.log);
    if (!messages.length) {
      this.log.append(
        h('div', { class: 'chat-empty' },
          h('div', { style: 'font-weight:650;color:var(--text);margin-bottom:4px' }, 'No messages yet'),
          'Talk to the tutor with the mic, or type here. Everything said in the lesson is kept as a transcript.'),
      );
      return;
    }
    for (const m of messages) this.log.append(this.renderMsg(m));
    this.stick = true;
    this.log.scrollTop = this.log.scrollHeight;
  }

  append(m: ChatMessage) {
    this.log.querySelector('.chat-empty')?.remove();
    const el = this.renderMsg(m);
    this.log.append(el);
    if (m.role === 'user') this.stick = true;
    if (this.stick) this.log.scrollTop = this.log.scrollHeight;
    return el;
  }

  /** Update a message element in place (for streaming replies). */
  update(el: HTMLElement, text: string) {
    const t = el.querySelector('.text');
    if (t) t.innerHTML = richText(text);
    if (this.stick) this.log.scrollTop = this.log.scrollHeight;
  }

  private renderMsg(m: ChatMessage) {
    if (m.role === 'system') return h('div', { class: 'msg system' }, m.text);
    const time = new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const text = h('div', { class: 'text' });
    text.innerHTML = richText(m.text);
    return h(
      'div',
      { class: 'msg ' + m.role },
      h('div', { class: 'av' }, icon(m.role === 'tutor' ? Sparkles : UserRound, 15)),
      h('div', { class: 'bubble' },
        h('div', { class: 'meta' }, m.role === 'tutor' ? 'Tutor' : 'You', h('time', null, time),
          m.role === 'tutor' && h('button', { class: 'icon-btn speak', 'aria-label': 'Read aloud', 'data-tip': 'Read aloud', onclick: () => this.onSpeak(m.text) }, icon(Volume2, 14))),
        text),
    );
  }
}
