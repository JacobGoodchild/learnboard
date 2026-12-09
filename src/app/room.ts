import { Point } from 'fabric';
import {
  AudioLines,
  Captions as CaptionsIcon,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileImage,
  FileText,
  Grid3x3,
  History,
  Keyboard,
  Maximize,
  MessageSquareText,
  Mic,
  MicOff,
  Minus,
  Moon,
  PhoneOff,
  Plus,
  Redo2,
  Settings as SettingsIcon,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  LocateFixed,
  LocateOff,
  Camera,
  FileUp,
} from 'lucide';
import { AnimationHost } from '../animations/host';
import { getAnimation } from '../animations/library';
import { Board, SHAPE_TOOLS, type Tool } from '../board/board';
import { MathObject, GraphObject, InkStroke, EmbedObject } from '../board/objects';
import { inkColorFor, type Background } from '../board/paper';
import { debounce, uid } from '../core/events';
import { resolvedPaper, resolvedTheme, settings } from '../core/settings';
import { hydrateAssets } from '../lesson/db';
import { lessonToFile } from '../lesson/transfer';
import { lessons, newLesson, newPage, type ChatMessage, type Lesson } from '../lesson/lesson';
import { TutorHands } from '../tutor/actions';
import { createDemoBrain } from '../tutor/demoBrain';
import { Captions, Tiles } from '../ui/call';
import { ChatPanel } from '../ui/chat';
import { h, icon, clear, isTyping, modKey } from '../ui/dom';
import { openGraphEditor } from '../ui/graphEditor';
import { openMathEditor } from '../ui/mathEditor';
import { confirmDialog, dialog, menu, popover, toast } from '../ui/overlays';
import { TOOL_KEYS, buildOptionsBar, buildToolRail } from '../ui/tools';
import { Listener, Speaker } from '../voice/speech';
import { canUseCamera, choosePdfPages, downloadUrl, pickFile, renderPdf, safeName, storeBlob, takePhoto } from './files';
import { TutorController } from './tutorController';
import { openSettings } from './settingsDialog';
import { isFirstVisit, showWelcome } from './welcome';
import { openLessons, openSummary } from './lessonsDialog';
import { brainFor } from '../tutor/brains';
import { brainManager } from '../tutor/llm/manager';
import { convertInkToMath, readStudentWriting } from '../handwriting/convert';
import { setupAutoMath } from '../handwriting/autoMath';
import { mathsInSpeech, sentenceToLatex, writeCommand } from '../voice/spokenMaths';
import { voiceCommand, type VoiceCommand } from '../voice/commands';
import { speakable } from '../voice/mathSpeech';
import { WhisperEngine } from '../voice/whisper';

export class Room {
  lesson!: Lesson;
  board!: Board;
  hands!: TutorHands;
  anims!: AnimationHost;
  speaker = new Speaker();
  listener = new Listener();
  private autoMath!: ReturnType<typeof setupAutoMath>;
  private dictating = false;
  private lastDictated: MathObject | null = null;
  private dictateToast: HTMLElement | null = null;
  tiles = new Tiles();
  captions = new Captions();
  chat = new ChatPanel();
  tutor!: TutorController;

  private root: HTMLElement;
  private boardArea!: HTMLElement;
  private titleInput!: HTMLInputElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private zoomLabel!: HTMLButtonElement;
  private followBtn!: HTMLButtonElement;
  private offscreenToast: HTMLElement | null = null;
  private pageStrip!: HTMLElement;
  private pageLabel!: HTMLElement;
  private timerEl!: HTMLElement;
  private micBtn!: HTMLButtonElement;
  private handsFreeBtn!: HTMLButtonElement;
  private chatBtn!: HTMLButtonElement;
  private statusEl!: HTMLElement;
  private timerRunning = true;
  private unread = 0;
  private switching = false;
  private saveSoon: () => void;
  private thumbSoon: () => void;

  constructor(root: HTMLElement) {
    this.root = root;
    this.saveSoon = debounce(() => this.save(), 700);
    this.thumbSoon = debounce(() => this.updateThumb(), 1200);
    this.tiles.onCameraError = (m) => toast(m);
  }

  /* ================================================================ */
  /* Boot                                                              */
  /* ================================================================ */

  async start() {
    this.buildLayout();
    this.board = new Board(this.boardArea.querySelector('.board-host') as HTMLElement);
    this.board.fingerDraws = settings.get('fingerDraws');
    this.board.liveInsets = () => {
      const host = this.boardArea.getBoundingClientRect();
      const rail = this.boardArea.querySelector('.toolrail')?.getBoundingClientRect();
      const strip = this.boardArea.querySelector('.pagestrip')?.getBoundingClientRect();
      return {
        left: rail && rail.width ? rail.right - host.left + 16 : 40,
        top: 40,
        right: 40,
        // the page strip, plus room for a two-line caption above it
        bottom: strip && strip.height ? host.bottom - strip.top + 70 : 130,
      };
    };
    this.board.snapShapes = settings.get('snapShapes');
    this.anims = new AnimationHost(this.board, this.boardArea);
    this.hands = new TutorHands(this.board, {
      newPage: async (bg) => this.addPage((bg as Background) ?? undefined),
      gotoPage: async (i) => this.gotoPage(i),
      clearPage: () => this.board.clear(),
      insertAnimation: async (id, params, at) => {
        const obj = this.anims.insert(id, params, at, 'topleft');
        if (!obj) return null;
        obj.author = 'tutor';
        this.board.add(obj);
        return obj;
      },
      follow: () => settings.get('followTutor'),
      offscreen: (r) => this.tutorOffscreen(r),
      pageInfo: () => ({ index: this.lesson.pageIndex, count: this.lesson.pages.length }),
    });
    this.tutor = new TutorController(createDemoBrain(), {
      hands: this.hands,
      speaker: this.speaker,
      chat: this.chat,
      tiles: this.tiles,
      captions: this.captions,
      messages: () => this.lesson.chat,
      addMessage: (m) => this.addMessage(m),
      changed: () => this.saveSoon(),
      snapshot: async () => {
        // nothing on the board: no picture (it costs a slow computer half a minute to look at one)
        if (!this.board.canvas.getObjects().length) return '';
        // and keep it small: the AI reads a picture in tiles, so a big one is slow and gains little
        const c = this.board.snapshot(1, 30);
        const k = Math.min(1, 768 / Math.max(c.width, c.height));
        if (k >= 1) return c.toDataURL('image/png');
        const s = document.createElement('canvas');
        s.width = Math.round(c.width * k);
        s.height = Math.round(c.height * k);
        const ctx = s.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(c, 0, 0, s.width, s.height);
        return s.toDataURL('image/png');
      },
      readHandwriting: () => readStudentWriting(this.board),
    });
    this.buildChrome();
    this.bindBoard();
    this.bindVoice();
    this.bindKeys();
    this.bindDrop();
    this.applyTheme();
    settings.on('change', ({ key }) => this.onSetting(key));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());

    const saved = await lessons.loadCurrent();
    const first = isFirstVisit();
    // on a first visit the welcome card comes first; the tutor greets once it is closed
    await this.openLesson(saved ?? newLesson(settings.get('defaultBackground')), !saved, !first);
    setInterval(() => this.tickTimer(), 1000);
    this.applyBrainSetting(false);
    // a freshly connected brain takes over even if the setting already said so (reconnect, new model, reload)
    brainManager.on('ready', () => this.applyBrainSetting(true));
    brainManager.restore();
    window.addEventListener('beforeunload', () => this.save());
    this.watchOtherTabs();
    if (first) {
      showWelcome({
        demo: () => this.tutor.ask('Start the demo lesson'),
        settings: () => openSettings(this, 'Tutor'),
        closed: () => this.tutor.greet(),
      });
    }
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.save());
  }

  async openLesson(lesson: Lesson, fresh = false, greet = true) {
    this.tutor?.interrupt();
    if (this.lesson && this.lesson.id !== lesson.id) await this.save();
    this.lesson = lesson;
    this.titleInput.value = lesson.title;
    this.chat.render(lesson.chat);
    this.chat.setSuggestions([]);
    this.hands.resetLayout();
    this.timerRunning = !lesson.ended;
    await this.showPage(Math.min(lesson.pageIndex, lesson.pages.length - 1), false);
    this.renderPages();
    lessons.setCurrent(lesson.id);
    this.tickTimer(false);
    if (!lesson.pages[lesson.pageIndex]?.thumb) this.thumbSoon();
    if (fresh) {
      await this.save();
      if (greet) setTimeout(() => this.tutor.greet(), 600);
    }
  }

  /* ================================================================ */
  /* Layout                                                            */
  /* ================================================================ */

  private buildLayout() {
    this.titleInput = h('input', {
      class: 'lesson-title',
      'aria-label': 'Lesson title',
      spellcheck: false,
      onchange: () => {
        this.lesson.title = this.titleInput.value.trim() || 'Untitled lesson';
        this.save();
      },
      onkeydown: (e: KeyboardEvent) => e.key === 'Enter' && this.titleInput.blur(),
    }) as HTMLInputElement;

    this.boardArea = h('div', { class: 'board-area' }, h('div', { class: 'board-host' }), h('div', { class: 'dropzone' }, 'Drop an image or PDF to put it on the board'));
    const stage = h('main', { class: 'stage' }, this.boardArea, this.chat.el);
    const top = h('header', { class: 'topbar' });
    const call = h('footer', { class: 'callbar' });
    this.root.append(h('div', { class: 'app' }, top, stage, call));
  }

  private buildChrome() {
    const top = this.root.querySelector('.topbar') as HTMLElement;
    const call = this.root.querySelector('.callbar') as HTMLElement;
    const ib = (label: string, ico: any, run: (e: MouseEvent) => void, tipPos = 'bottom', extra = '') =>
      h('button', { class: 'icon-btn ' + extra, 'aria-label': label, 'data-tip': label, 'data-tip-pos': tipPos, onclick: run }, icon(ico, 19));

    this.undoBtn = ib(`Undo  ${modKey}+Z`, Undo2, () => this.board.undo());
    this.redoBtn = ib(`Redo  ${modKey}+Shift+Z`, Redo2, () => this.board.redo());
    const bgBtn = ib('Paper & background', Grid3x3, () => this.backgroundMenu(bgBtn));
    const exportBtn = ib('Export', Download, () => this.exportMenu(exportBtn));
    const historyBtn = ib('Lessons', History, () => openLessons(this));
    const themeBtn = ib('Light / dark', resolvedTheme() === 'dark' ? Sun : Moon, () => {
      settings.set('theme', resolvedTheme() === 'dark' ? 'light' : 'dark');
    });
    themeBtn.classList.add('theme-btn');
    const settingsBtn = ib('Settings', SettingsIcon, () => openSettings(this));
    const helpBtn = ib('Help: things to say and shortcuts  ?', Keyboard, () => this.showShortcuts());
    this.statusEl = h('span', { class: 'status-pill hide-narrow' }, h('span', { class: 'dot' }), 'Saved');

    top.append(
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, icon(Sparkles, 16, 2.2)), h('h1', { class: 'name' }, 'Learnboard')),
      this.titleInput,
      h('div', { class: 'spacer' }),
      this.statusEl,
      h('div', { class: 'divider hide-narrow' }),
      this.undoBtn,
      this.redoBtn,
      h('div', { class: 'divider' }),
      bgBtn,
      exportBtn,
      historyBtn,
      themeBtn,
      helpBtn,
      settingsBtn,
    );

    // Board overlays
    const autoMath = (this.autoMath = setupAutoMath(this.board, (latex) => {
      // wrote something with an equals sign (an answer, or a step): offer to check it in one tap
      if (latex.includes('=')) this.chat.addSuggestion('Check my answer');
    }));
    const actions = {
      openMath: () => openMathEditor(this.board),
      openGraph: (initial?: string) => openGraphEditor(this.board, undefined, initial),
      insertFile: () => this.insertMenu(),
      openAnimations: () => this.anims.openGallery((def) => this.insertAnimation(def.id)),
      convertInk: () => convertInkToMath(this.board),
      autoMath: {
        on: () => settings.get('autoMath'),
        toggle: async () => {
          if (settings.get('autoMath')) autoMath.disable();
          else await autoMath.enable();
          this.board.setStyle({}); // redraw the options bar
        },
        convertAll: () => void autoMath.convertAll(),
      },
      askAbout: () => void this.askAboutSelection(),
    };
    const opt = buildOptionsBar(this.board, actions);
    this.zoomLabel = h('button', { class: 'zoom-label', 'aria-label': 'Reset zoom to 100%', 'data-tip': 'Reset to 100%', onclick: () => this.board.setZoom(1) }, '100%') as HTMLButtonElement;
    this.followBtn = ib('Follow the tutor', LocateFixed, () => settings.set('followTutor', !settings.get('followTutor')), 'top') as HTMLButtonElement;
    this.syncFollow();
    const viewctl = h(
      'div',
      { class: 'viewctl panel' },
      ib('Zoom out', Minus, () => this.board.zoomBy(1 / 1.25), 'top'),
      this.zoomLabel,
      ib('Zoom in', Plus, () => this.board.zoomBy(1.25), 'top'),
      ib(`Fit to content  Shift+1`, Maximize, () => this.board.fitToContent(), 'top'),
      this.followBtn,
    );
    this.pageLabel = h('span', { class: 'page-label' });
    this.pageStrip = h('div', { class: 'thumbs' });
    const pages = h(
      'div',
      { class: 'pagestrip panel' },
      ib('Previous page  PgUp', ChevronLeft, () => this.gotoPage(this.lesson.pageIndex - 1), 'top'),
      this.pageLabel,
      ib('Next page  PgDn', ChevronRight, () => this.gotoPage(this.lesson.pageIndex + 1), 'top'),
      this.pageStrip,
      ib('New page', Plus, () => this.addPage(), 'top'),
    );
    this.boardArea.append(buildToolRail(this.board, actions), opt.el, viewctl, pages, this.tiles.el, this.captions.el);
    new ResizeObserver(() => (this.board.insets.right = this.tiles.el.offsetWidth + 24)).observe(this.tiles.el);

    // Call bar
    this.timerEl = h('button', { class: 'timer', 'data-tip': 'Lesson timer (click to pause)', onclick: () => {
      this.timerRunning = !this.timerRunning;
      this.tickTimer(false);
    } }, h('span', { class: 'rec' }), h('span', { class: 't' }, '00:00'));
    const brainName = h('span', { class: 'status-pill hide-narrow brain-name' });
    this.micBtn = h('button', { class: 'call-btn mic', 'aria-label': 'Talk', 'data-tip': 'Hold to talk, or click to start and stop  (hold Q)' }, icon(MicOff, 21), h('span', { class: 'lbl' }, 'Talk')) as HTMLButtonElement;
    this.handsFreeBtn = h('button', { class: 'call-btn', 'aria-label': 'Hands-free', 'data-tip': 'Hands-free: just talk, no button', onclick: () => settings.set('handsFree', !settings.get('handsFree')) }, icon(AudioLines, 21), h('span', { class: 'lbl' }, 'Hands-free')) as HTMLButtonElement;
    const capBtn = h('button', { class: 'call-btn', 'aria-label': 'Captions', 'data-tip': 'Live captions', onclick: () => settings.set('captions', !settings.get('captions')) }, icon(CaptionsIcon, 21), h('span', { class: 'lbl' }, 'Captions'));
    const voiceBtn = h('button', { class: 'call-btn', 'aria-label': 'Voice on', 'data-tip': 'Tutor speaks out loud', onclick: () => settings.set('ttsEnabled', !settings.get('ttsEnabled')) });
    this.chatBtn = h('button', { class: 'call-btn', 'aria-label': 'Chat', 'data-tip': 'Chat & transcript', onclick: () => this.chat.setOpen(!this.chat.open) }, icon(MessageSquareText, 21), h('span', { class: 'lbl' }, 'Chat')) as HTMLButtonElement;
    const endBtn = h('button', { class: 'end-btn', onclick: () => this.endLesson() }, icon(PhoneOff, 18), h('span', { class: 'hide-narrow' }, 'End lesson'));
    call.append(
      h('div', { class: 'left' }, this.timerEl, brainName),
      h('div', { class: 'center' }, this.micBtn, this.handsFreeBtn, capBtn, voiceBtn, this.chatBtn),
      h('div', { class: 'right' }, endBtn),
    );

    const syncCall = () => {
      this.handsFreeBtn.classList.toggle('active', settings.get('handsFree'));
      capBtn.classList.toggle('active', settings.get('captions'));
      this.captions.setEnabled(settings.get('captions'));
      clear(voiceBtn);
      voiceBtn.append(icon(settings.get('ttsEnabled') ? Volume2 : VolumeX, 21), h('span', { class: 'lbl' }, settings.get('ttsEnabled') ? 'Voice on' : 'Voice off'));
      voiceBtn.classList.toggle('active', settings.get('ttsEnabled'));
      voiceBtn.setAttribute('aria-label', settings.get('ttsEnabled') ? 'Voice on' : 'Voice off');
      brainName.textContent = '';
      brainName.append(h('span', { class: 'dot', style: { background: 'var(--tutor)' } }), this.tutor.brain.name);
      clear(themeBtn);
      themeBtn.append(icon(resolvedTheme() === 'dark' ? Sun : Moon, 19));
    };
    this.syncCall = syncCall;
    syncCall();

    this.chat.onSend = (text) => this.tutor.ask(text);
    this.chat.onSpeak = (text) => this.speaker.say(text);
    this.chat.onToggle = (open) => {
      this.chatBtn.classList.toggle('active', open);
      if (open) {
        this.unread = 0;
        this.chatBtn.querySelector('.badge')?.remove();
      }
      setTimeout(() => this.board.resize(), 280);
    };
    this.chat.setOpen(window.innerWidth > 1280, false);
  }

  syncCall = () => {};

  /* ================================================================ */
  /* Board wiring                                                      */
  /* ================================================================ */

  private bindBoard() {
    const b = this.board;
    b.on('change', () => {
      this.markDirty();
      this.thumbSoon();
    });
    b.on('history', ({ canUndo, canRedo }) => {
      this.undoBtn.disabled = !canUndo;
      this.redoBtn.disabled = !canRedo;
    });
    b.on('viewport', ({ zoom }) => (this.zoomLabel.textContent = Math.round(zoom * 100) + '%'));
    b.on('editMath', (m) => openMathEditor(b, m));
    b.on('editGraph', (g) => openGraphEditor(b, g));
  }

  private markDirty() {
    if (!this.statusEl.classList.contains('bad')) this.statusEl.lastChild!.textContent = 'Saving…';
    this.saveSoon();
  }

  async save() {
    if (!this.lesson || this.switching) return;
    const page = this.lesson.pages[this.lesson.pageIndex];
    if (page && this.board) page.json = this.board.serialize();
    try {
      await lessons.save(this.lesson);
    } catch (err) {
      console.warn('save failed', err);
      this.setSaveStatus('Not saved', true);
      if (!this.warnedSave) {
        this.warnedSave = true;
        toast("This browser isn't letting learnboard save (private browsing can do this). Save the lesson as a file to keep it.", {
          ms: 20000,
          action: { label: 'Save as file', run: () => void this.downloadLessonFile() },
        });
      }
      return;
    }
    this.setSaveStatus('Saved');
  }

  private warnedSave = false;
  /** True while the browser refuses to store lessons. */
  saveBlocked = false;

  private setSaveStatus(text: string, bad = false) {
    this.saveBlocked = bad;
    if (!this.statusEl) return;
    this.statusEl.lastChild!.textContent = text;
    this.statusEl.classList.toggle('bad', bad);
    this.statusEl.title = bad ? 'Your work is not being saved in this browser. Use Lessons, then Save as a file.' : '';
  }

  async downloadLessonFile() {
    const page = this.lesson.pages[this.lesson.pageIndex];
    if (page && this.board) page.json = this.board.serialize();
    const url = URL.createObjectURL(await lessonToFile(this.lesson));
    downloadUrl(url, `${safeName(this.lesson.title)}.learnboard.json`);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  updateThumb() {
    const page = this.lesson.pages[this.lesson.pageIndex];
    if (!page) return;
    try {
      const b = this.board.contentBounds();
      if (!b) page.thumb = undefined;
      else {
        const pad = 40;
        const w = b.w + pad * 2;
        const hh = b.h + pad * 2;
        // thumbs are 3:2, so widen the region to that shape
        const ratio = 1.5;
        let rw = w;
        let rh = hh;
        if (rw / rh > ratio) rh = rw / ratio;
        else rw = rh * ratio;
        const scale = Math.min(1, 228 / rw);
        const c = this.board.renderRegion({ x: b.x + b.w / 2 - rw / 2, y: b.y + b.h / 2 - rh / 2, w: rw, h: rh }, scale);
        page.thumb = c.toDataURL('image/jpeg', 0.72);
      }
    } catch {
      /* tainted or empty canvas: skip */
    }
    this.renderPages();
    this.saveSoon();
  }

  /* ================================================================ */
  /* Pages                                                             */
  /* ================================================================ */

  private async showPage(index: number, saveFirst = true) {
    const L = this.lesson;
    if (saveFirst && L.pages[L.pageIndex]) {
      L.pages[L.pageIndex].json = this.board.serialize();
      this.updateThumb();
    }
    L.pageIndex = Math.max(0, Math.min(L.pages.length - 1, index));
    const page = L.pages[L.pageIndex];
    this.switching = true;
    try {
      this.board.setPaper(resolvedPaper(), page.background);
      await this.board.loadPage(page.id, await hydrateAssets(page.json));
    } finally {
      this.switching = false;
    }
    // re-apply paper so old pages' default ink matches the current paper
    this.board.setPaper(resolvedPaper(), page.background);
    this.board.resetView(false);
    this.hands.resetLayout();
    this.anims.hideControls();
    this.renderPages();
  }

  async gotoPage(index: number) {
    if (index < 0 || index >= this.lesson.pages.length || index === this.lesson.pageIndex) return;
    await this.showPage(index);
    this.saveSoon();
  }

  async addPage(background?: Background) {
    const bg = background ?? this.lesson.pages[this.lesson.pageIndex]?.background ?? settings.get('defaultBackground');
    this.lesson.pages[this.lesson.pageIndex].json = this.board.serialize();
    this.updateThumb();
    this.lesson.pages.splice(this.lesson.pageIndex + 1, 0, newPage(bg));
    await this.showPage(this.lesson.pageIndex + 1, false);
    this.saveSoon();
  }

  private async duplicatePage(i: number) {
    if (i === this.lesson.pageIndex) this.lesson.pages[i].json = this.board.serialize();
    const src = this.lesson.pages[i];
    this.lesson.pages.splice(i + 1, 0, { ...src, id: uid('p') });
    await this.showPage(i + 1, i !== this.lesson.pageIndex);
    this.saveSoon();
  }

  private async deletePage(i: number) {
    if (this.lesson.pages.length === 1) {
      this.board.clear();
      return;
    }
    const ok = await confirmDialog('Delete page?', `Page ${i + 1} and everything on it will be removed.`, 'Delete page', true);
    if (!ok) return;
    this.lesson.pages.splice(i, 1);
    const next = Math.min(i, this.lesson.pages.length - 1);
    this.lesson.pageIndex = -1;
    await this.showPage(next, false);
    this.saveSoon();
  }

  private renderPages() {
    const L = this.lesson;
    this.pageLabel.textContent = `${L.pageIndex + 1} / ${L.pages.length}`;
    clear(this.pageStrip);
    L.pages.forEach((p, i) => {
      const t = h('button', {
        class: 'thumb' + (i === L.pageIndex ? ' active' : ''),
        'aria-label': `Page ${i + 1}`,
        style: p.thumb ? { backgroundImage: `url(${p.thumb})` } : undefined,
        onclick: () => this.gotoPage(i),
        oncontextmenu: (e: MouseEvent) => {
          e.preventDefault();
          popover(t, menu([
            { label: 'Duplicate page', icon: Copy, run: () => this.duplicatePage(i) },
            { label: 'Delete page', icon: Trash2, run: () => this.deletePage(i) },
          ]), 'top');
        },
      }, h('span', { class: 'num' }, String(i + 1)));
      this.pageStrip.append(t);
      if (i === L.pageIndex) requestAnimationFrame(() => t.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    });
  }

  private backgroundMenu(anchor: HTMLElement) {
    const page = this.lesson.pages[this.lesson.pageIndex];
    const setBg = (bg: Background) => {
      page.background = bg;
      this.board.setPaper(resolvedPaper(), bg);
      this.saveSoon();
    };
    const paper = settings.get('paper');
    popover(anchor, menu([
      { title: 'This page' },
      { label: 'Plain', active: page.background === 'plain', run: () => setBg('plain') },
      { label: 'Squared', active: page.background === 'squares', run: () => setBg('squares') },
      { label: 'Dotted', active: page.background === 'dots', run: () => setBg('dots') },
      { label: 'Graph paper', active: page.background === 'graph', run: () => setBg('graph') },
      'sep',
      { title: 'Paper colour' },
      { label: 'Match light / dark mode', active: paper === 'auto', run: () => settings.set('paper', 'auto') },
      { label: 'Always white', active: paper === 'light', run: () => settings.set('paper', 'light') },
      { label: 'Always dark (chalkboard)', active: paper === 'dark', run: () => settings.set('paper', 'dark') },
    ]), 'bottom-end');
  }

  /* ================================================================ */
  /* Insert / export                                                    */
  /* ================================================================ */

  insertAnimation(id: string) {
    const obj = this.anims.insert(id);
    if (!obj) return;
    if (!getAnimation(id)?.tool) this.board.findFreeSpot(obj);
    this.board.add(obj, { select: true });
  }

  /**
   * Two tabs on the same lesson would save over each other. Tabs tell each other which lesson they
   * have open (on this device only), and warn when it's the same one.
   */
  private watchOtherTabs() {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('learnboard-tabs');
    let warnedFor = '';
    const warn = () => {
      if (warnedFor === this.lesson?.id) return;
      warnedFor = this.lesson.id;
      toast('This lesson is also open in another tab. Use one tab at a time, or changes in one can overwrite the other.', { ms: 15000 });
    };
    ch.onmessage = (e) => {
      const m = e.data as { type: 'open' | 'here'; lesson: string };
      if (!this.lesson || m.lesson !== this.lesson.id) return;
      if (m.type === 'open') ch.postMessage({ type: 'here', lesson: this.lesson.id });
      warn();
    };
    let announced = '';
    const announce = () => {
      if (!this.lesson || announced === this.lesson.id) return;
      announced = this.lesson.id;
      ch.postMessage({ type: 'open', lesson: this.lesson.id });
    };
    announce();
    // and again whenever a different lesson is opened
    setInterval(announce, 2000);
  }

  /** "Ask the tutor" on a selection: the question names what's selected, and the board summary marks it. */
  async askAboutSelection() {
    const sel = this.board.selected();
    if (!sel.length) return;
    const parts: string[] = [];
    for (const o of sel) {
      if (o instanceof MathObject) parts.push(`$${o.latex}$`);
      else if (o instanceof GraphObject) parts.push(`the graph of ${o.fns.map((f) => `$${f.expr}$`).join(' and ') || 'these axes'}`);
      else if (typeof (o as any).text === 'string' && (o as any).text.trim()) parts.push(`“${(o as any).text.trim().slice(0, 200)}”`);
      else if (o.kind === 'image') parts.push('this picture');
      else if (o instanceof EmbedObject) parts.push(`the ${getAnimation(o.animId)?.title.toLowerCase() ?? 'animation'}`);
    }
    if (sel.some((o) => o instanceof InkStroke)) parts.push('what I’ve written here');
    const what = [...new Set(parts)].slice(0, 4);
    const list = what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what[what.length - 1]}` : what[0] ?? 'this';
    this.chat.setOpen(true);
    await this.tutor.ask(`Can you help me with ${list}?`);
  }

  /** The insert button: straight to the file picker, or a choice when there's a camera too. */
  insertMenu() {
    const anchor = this.root.querySelector<HTMLElement>('.toolrail [aria-label^="Insert image"]');
    if (!canUseCamera() || !anchor) return void this.insertFile();
    popover(anchor, menu([
      { label: 'Image or PDF from a file', icon: FileUp, run: () => void this.insertFile() },
      { label: 'Take a photo (e.g. of written work)', icon: Camera, run: () => void this.insertPhoto() },
    ]), 'right');
  }

  async insertPhoto() {
    const photo = await takePhoto();
    if (photo) await this.insertFile(photo);
  }

  async insertFile(file?: File | null, at?: Point) {
    file ??= await pickFile('image/*,application/pdf');
    if (!file) return;
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const t = toast('Reading PDF…', { ms: 60000 });
        const pages = await renderPdf(file, (d, n) => (t.firstChild!.textContent = `Reading PDF… page ${d} of ${n}`));
        t.remove();
        const choice = pages.length === 1 ? { pages, mode: 'this-page' as const } : await choosePdfPages(pages, file.name);
        if (!choice) return;
        for (let i = 0; i < choice.pages.length; i++) {
          const p = choice.pages[i];
          const { id, url } = await storeBlob(p.blob);
          if (choice.mode === 'new-pages') {
            if (i > 0 || this.board.canvas.getObjects().length) await this.addPage('plain');
            const img = await this.board.addImage(url, id, { select: false, extra: { pdfName: file.name, pdfPage: p.index } });
            img.scaleToWidth(900);
            img.setPositionByOrigin(new Point(80, 40), 'left', 'top');
            img.setCoords();
            this.board.commit();
            this.board.fitToContent(false);
          } else {
            const c = this.board.viewCenter();
            await this.board.addImage(url, id, { at: new Point(c.x + i * 30, c.y + i * 30), extra: { pdfName: file.name, pdfPage: p.index } });
          }
        }
        toast(`Added ${choice.pages.length} page${choice.pages.length === 1 ? '' : 's'} from the PDF`);
      } else if (file.type.startsWith('image/')) {
        const { id, url } = await storeBlob(file);
        await this.board.addImage(url, id, { at });
      } else toast('That file type is not supported. Use an image or a PDF.');
    } catch (e) {
      console.error(e);
      toast('Sorry, that file could not be read.');
    }
  }

  private exportMenu(anchor: HTMLElement) {
    popover(anchor, menu([
      { label: 'This page as PNG', icon: FileImage, run: () => this.exportPng() },
      { label: 'Lesson notes as PDF (board + chat)', icon: FileText, run: () => this.exportPdf(true) },
      { label: 'Board pages only as PDF', icon: FileText, run: () => this.exportPdf(false) },
    ]), 'bottom-end');
  }

  exportPng() {
    const c = this.board.snapshot(2);
    downloadUrl(c.toDataURL('image/png'), `${safeName(this.lesson.title)}-page-${this.lesson.pageIndex + 1}.png`);
  }

  async exportPdf(withNotes = true) {
    const t = toast('Making PDF…', { ms: 60000 });
    try {
      const { jsPDF } = await import('jspdf');
      const start = this.lesson.pageIndex;
      let pdf: InstanceType<typeof jsPDF> | null = null;
      for (let i = 0; i < this.lesson.pages.length; i++) {
        await this.showPage(i);
        const c = this.board.snapshot(2);
        const w = c.width / 2;
        const hh = c.height / 2;
        const orient = w >= hh ? 'landscape' : 'portrait';
        if (!pdf) pdf = new jsPDF({ orientation: orient, unit: 'px', format: [w, hh], hotfixes: ['px_scaling'] });
        else pdf.addPage([w, hh], orient);
        pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, hh);
      }
      await this.showPage(start);
      // then the conversation, as A4 notes pages
      if (withNotes && pdf && this.lesson.chat.some((m) => m.role === 'user')) {
        const { transcriptPages, A4 } = await import('../lesson/notes');
        for (const c of await transcriptPages(this.lesson)) {
          pdf.addPage([A4.w, A4.h], 'portrait');
          pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, A4.w, A4.h);
        }
      }
      pdf?.save(`${safeName(this.lesson.title)}.pdf`);
    } catch (e) {
      console.error(e);
      toast('Sorry, the PDF could not be made.');
    } finally {
      t.remove();
    }
  }

  private bindDrop() {
    const zone = this.boardArea.querySelector('.dropzone')!;
    let depth = 0;
    this.boardArea.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      depth++;
      zone.classList.add('show');
    });
    this.boardArea.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (!depth) zone.classList.remove('show');
    });
    this.boardArea.addEventListener('dragover', (e) => e.preventDefault());
    this.boardArea.addEventListener('drop', (e) => {
      e.preventDefault();
      depth = 0;
      zone.classList.remove('show');
      const file = e.dataTransfer?.files?.[0];
      if (file) this.insertFile(file);
    });
    document.addEventListener('copy', (e) => {
      if (isTyping(e) || this.board.isEditingText() || !this.board.selected().length) return;
      this.board.copy();
      e.clipboardData?.setData('text/plain', 'learnboard:objects');
      e.preventDefault();
    });
    document.addEventListener('cut', (e) => {
      if (isTyping(e) || this.board.isEditingText() || !this.board.selected().length) return;
      this.board.copy();
      e.clipboardData?.setData('text/plain', 'learnboard:objects');
      e.preventDefault();
      this.board.deleteSelection();
    });
    document.addEventListener('paste', (e) => {
      if (isTyping(e) || this.board.isEditingText()) return;
      const files = [...(e.clipboardData?.files ?? [])];
      const text = e.clipboardData?.getData('text/plain') ?? '';
      e.preventDefault();
      if (files[0]) this.insertFile(files[0]);
      else if (text === 'learnboard:objects' || (!text && true)) this.board.paste();
      else if (/\\[a-zA-Z]+|\^|_\{/.test(text) && text.length < 400) openMathEditor(this.board, undefined, text.replace(/^\$+|\$+$/g, ''));
      else {
        const c = this.board.viewCenter();
        this.board.addText(text, c.x - 160, c.y - 20);
      }
    });
  }

  /* ================================================================ */
  /* Chat & voice                                                       */
  /* ================================================================ */

  addMessage(m: ChatMessage) {
    this.lesson.chat.push(m);
    this.chat.append(m);
    if (!this.chat.open && m.role === 'tutor') {
      this.unread++;
      if (!this.chatBtn.querySelector('.badge')) this.chatBtn.append(h('span', { class: 'badge' }));
    }
    this.saveSoon();
  }

  private bindVoice() {
    const l = this.listener;
    let pttStart = 0;
    let toggled = false;
    const startTalk = (continuous: boolean) => {
      this.tutor.interrupt();
      l.start(continuous);
    };
    this.micBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (settings.get('handsFree')) {
        settings.set('handsFree', false);
        return;
      }
      if (l.listening) {
        l.stop();
        toggled = false;
        return;
      }
      pttStart = Date.now();
      startTalk(false);
    });
    this.micBtn.addEventListener('pointerup', () => {
      if (!l.listening || settings.get('handsFree')) return;
      // a quick tap keeps the mic open until the next tap; a hold is push-to-talk
      if (Date.now() - pttStart < 350 && !toggled) {
        toggled = true;
        return;
      }
      toggled = false;
      l.stop();
    });

    l.setAlt(new WhisperEngine());
    l.on('state', (s) => {
      const on = s === 'listening';
      this.tiles.setMic(on);
      this.micBtn.classList.toggle('live', on);
      clear(this.micBtn);
      const micLabel = on ? (settings.get('handsFree') ? 'Listening' : 'Listening…') : 'Talk';
      this.micBtn.append(icon(on ? Mic : MicOff, 21), h('span', { class: 'lbl' }, micLabel));
      this.micBtn.setAttribute('aria-label', micLabel);
      if (!on) this.tiles.setUserSpeaking(false);
    });
    l.on('level', (v) => {
      this.tiles.setLevel(v);
      this.tiles.setUserSpeaking(v > 0.12);
    });
    l.on('interim', (text) => {
      // In hands-free mode, ignore what the mic hears while the tutor is talking (it may be the tutor itself).
      if (settings.get('handsFree') && this.speaker.speaking) return;
      if (!text) return this.captions.hide('user');
      this.captions.show('user', mathsInSpeech(text), { interim: true });
    });
    l.on('final', (text) => {
      if (settings.get('handsFree') && this.speaker.speaking) return;
      // "undo", "new page", "red pen": done straight away, no need for the trackpad
      const cmd = voiceCommand(text);
      if (cmd) {
        this.captions.show('user', text);
        void this.runVoiceCommand(cmd);
        return;
      }
      // dictation: every line they say goes on the board, words and maths together
      if (this.dictating) {
        const line = sentenceToLatex(text);
        this.captions.show('user', text);
        if (line) void this.writeSpokenMaths(line, true);
        return;
      }
      // "write x squared plus one": straight onto the board as the student's own maths
      const write = writeCommand(text);
      if (write) {
        this.captions.show('user', `$${write}$`);
        void this.writeSpokenMaths(write);
        return;
      }
      // spoken maths becomes real maths: "x squared minus four" → $x^{2} - 4$
      const said = mathsInSpeech(text);
      this.captions.show('user', said);
      this.tutor.ask(said);
    });
    l.on('error', (msg) => toast(msg, { ms: 6000 }));
  }

  private async runVoiceCommand(c: VoiceCommand) {
    const b = this.board;
    const done = (msg: string) => toast(msg, { ms: 2200 });
    switch (c.do) {
      case 'undo': await b.undo(); return done('Undone');
      case 'redo': await b.redo(); return done('Redone');
      case 'newPage': await this.addPage(); return done('New page');
      case 'nextPage':
        if (this.lesson.pageIndex >= this.lesson.pages.length - 1) return done("You're on the last page. Say new page for another.");
        return this.gotoPage(this.lesson.pageIndex + 1);
      case 'prevPage':
        if (this.lesson.pageIndex === 0) return done("You're on the first page");
        return this.gotoPage(this.lesson.pageIndex - 1);
      case 'zoomIn': return b.zoomBy(1.25);
      case 'zoomOut': return b.zoomBy(1 / 1.25);
      case 'fit': return b.fitToContent();
      case 'removeLast': {
        const mine = b.canvas.getObjects().filter((o) => (o as any).author === 'user');
        const last = mine[mine.length - 1];
        if (!last) return done("There's nothing of yours on this page to remove");
        b.canvas.remove(last);
        b.canvas.requestRenderAll();
        b.commit();
        return toast('Removed', { ms: 4000, action: { label: 'Undo', run: () => void b.undo() } });
      }
      case 'readBack': {
        // the newest typed maths on the page, read aloud (and shown, in case the voice is off)
        const maths = b.canvas.getObjects().filter((o): o is MathObject => o instanceof MathObject);
        const last = maths[maths.length - 1];
        if (!last) return done("There's no typed maths on this page to read yet");
        const words = speakable(`$${last.latex}$`);
        toast(words, { ms: 6000 });
        void this.speaker.say(`$${last.latex}$`);
        return;
      }
      case 'convertAll': await this.autoMath.convertAll(); return;
      case 'instantOn': await this.autoMath.enable(); b.setStyle({}); return;
      case 'instantOff': this.autoMath.disable(); b.setStyle({}); return done('Instant maths is off');
      case 'mathsEditor': return openMathEditor(b);
      case 'dictateOn': {
        this.dictating = true;
        this.lastDictated = null;
        if (!this.listener.listening) this.listener.start(true);
        this.dictateToast?.remove();
        this.dictateToast = toast('Writing what you say. Say “stop writing” when you’ve finished.', {
          ms: 3_600_000,
          action: { label: 'Stop', run: () => void this.runVoiceCommand({ do: 'dictateOff' }) },
        });
        return;
      }
      case 'dictateOff':
        this.dictating = false;
        this.dictateToast?.remove();
        if (this.listener.listening && !settings.get('handsFree')) this.listener.stop();
        return done('Stopped writing what you say');
      case 'tool': b.setTool(c.tool); return done(`${c.tool[0].toUpperCase()}${c.tool.slice(1)}`);
      case 'colour':
        b.setStyle({ color: c.colour === 'ink' ? inkColorFor(b.paper) : c.colour });
        if (b.tool !== 'pen' && !SHAPE_TOOLS.includes(b.tool)) b.setTool('pen');
        return done(`${c.label[0].toUpperCase()}${c.label.slice(1)} pen`);
    }
  }

  /** Maths the student said ("write …"), placed on the board in their pen colour. Dictated lines go one under another. */
  private async writeSpokenMaths(latex: string, dictated = false) {
    try {
      const c = this.board.viewCenter();
      const obj = await MathObject.create(latex, { color: this.board.style.color, size: 32, left: c.x, top: c.y });
      (obj as any).author = 'user';
      const prev = dictated && this.lastDictated && this.board.canvas.getObjects().includes(this.lastDictated) ? this.lastDictated : null;
      if (prev) {
        const r = prev.getBoundingRect();
        obj.setPositionByOrigin(new Point(r.left, r.top + r.height + 14), 'left', 'top');
        obj.setCoords();
        // leave room below for the captions
        this.board.ensureVisible({ x: r.left, y: r.top + r.height, w: obj.getScaledWidth(), h: obj.getScaledHeight() + 160 });
      } else this.board.findFreeSpot(obj);
      this.board.add(obj, { select: false, commit: true });
      if (dictated) this.lastDictated = obj;
      else toast('Written on the board', { ms: 4000, action: { label: 'Undo', run: () => void this.board.undo() } });
    } catch {
      toast("Sorry, I couldn't write that. Try saying it a little differently, or press M to type it.");
    }
  }

  private syncFollow() {
    const on = settings.get('followTutor');
    this.followBtn.classList.toggle('active', on);
    this.followBtn.setAttribute('aria-pressed', String(on));
    const label = on ? 'Following the tutor (click to look around freely)' : 'Not following the tutor (click to follow)';
    this.followBtn.setAttribute('aria-label', label);
    this.followBtn.dataset.tip = label;
    clear(this.followBtn);
    this.followBtn.append(icon(on ? LocateFixed : LocateOff, 19));
  }

  /** The tutor wrote somewhere off-screen while the student is looking around on their own. */
  private tutorOffscreen(r: { x: number; y: number; w: number; h: number }) {
    if (this.offscreenToast?.isConnected) this.offscreenToast.remove();
    this.offscreenToast = toast('The tutor wrote something out of view', {
      action: { label: 'Show me', run: () => this.board.ensureVisible(r) },
      ms: 8000,
    });
  }

  private onSetting(key: string) {
    if (key === 'followTutor') this.syncFollow();
    if (key === 'theme' || key === 'paper') this.applyTheme();
    if (key === 'handsFree') {
      if (settings.get('handsFree')) this.listener.start(true);
      else this.listener.stop();
    }
    if (key === 'fingerDraws') this.board.fingerDraws = settings.get('fingerDraws');
    if (key === 'snapShapes') this.board.snapShapes = settings.get('snapShapes');
    if (key === 'brain') this.applyBrainSetting(true);
    if (key === 'ttsEnabled' && !settings.get('ttsEnabled')) this.speaker.stop();
    this.syncCall();
  }

  private applyBrainSetting(announce: boolean) {
    const id = settings.get('brain');
    const brain = brainFor(id);
    if (!brain || brain === this.tutor.brain) return this.syncCall();
    this.tutor.setBrain(brain);
    this.syncCall();
    if (announce) this.addMessage({ id: uid('m'), role: 'system', text: `Tutor switched to: ${brain.name}`, at: Date.now() });
  }

  private applyTheme() {
    const theme = resolvedTheme();
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1a1e25' : '#ffffff');
    if (this.board && this.lesson) {
      this.board.setPaper(resolvedPaper(), this.lesson.pages[this.lesson.pageIndex].background);
      this.board.commit();
    }
    this.syncCall();
  }

  /* ================================================================ */
  /* Timer & ending                                                     */
  /* ================================================================ */

  private tickTimer(advance = true) {
    if (!this.lesson) return;
    if (advance && this.timerRunning && document.visibilityState === 'visible') this.lesson.elapsed++;
    const s = this.lesson.elapsed;
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    const txt = (hh ? hh + ':' : '') + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
    this.timerEl.querySelector('.t')!.textContent = txt;
    this.timerEl.classList.toggle('paused', !this.timerRunning);
  }

  async endLesson() {
    const ok = await confirmDialog('End the lesson?', 'The tutor will stop and you’ll get a summary. Your board is saved, and you can reopen it any time from Lessons.', 'End lesson', true);
    if (!ok) return;
    this.tutor.interrupt();
    this.listener.stop();
    this.tiles.stopCamera();
    if (settings.get('handsFree')) settings.set('handsFree', false);
    this.timerRunning = false;
    this.lesson.ended = true;
    await this.save();
    openSummary(this);
  }

  /* ================================================================ */
  /* Keyboard                                                           */
  /* ================================================================ */

  private bindKeys() {
    let qDown = false;
    window.addEventListener('keydown', (e) => {
      if (isTyping(e) || this.board.isEditingText() || document.querySelector('.scrim')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod) {
        if (k === 'z' && !e.shiftKey) this.board.undo();
        else if ((k === 'z' && e.shiftKey) || k === 'y') this.board.redo();
        else if (k === 'd') this.board.duplicate();
        else if (k === 'a') this.board.selectAll();
        else if (k === 's') {
          this.save();
          toast('Saved in this browser');
        } else if (k === '=' || k === '+') this.board.zoomBy(1.25);
        else if (k === '-') this.board.zoomBy(1 / 1.25);
        else if (k === '0') this.board.setZoom(1);
        else if (k === 'e') this.exportPng();
        else return;
        e.preventDefault();
        return;
      }
      if (e.altKey) return;
      if (k === 'delete' || k === 'backspace') {
        this.board.deleteSelection();
        e.preventDefault();
      } else if (k === 'escape') {
        if (this.tutor.busy) this.tutor.interrupt();
        if (this.board.selected().length) { this.board.canvas.discardActiveObject(); this.board.canvas.requestRenderAll(); }
        else this.board.setTool('select');
      } else if (e.key === '!' || (e.shiftKey && e.code === 'Digit1')) this.board.fitToContent();
      else if (k === 'pagedown') this.gotoPage(this.lesson.pageIndex + 1);
      else if (k === 'pageup') this.gotoPage(this.lesson.pageIndex - 1);
      else if (k === 'm') {
        e.preventDefault();
        openMathEditor(this.board);
      } else if (k === 'g') {
        e.preventDefault();
        openGraphEditor(this.board);
      } else if (k === '?') this.showShortcuts();
      else if (k === 'q' && !qDown && !e.repeat) {
        qDown = true;
        this.tutor.interrupt();
        this.listener.start(false);
      } else if (k === '[' || k === ']') {
        const up = k === ']';
        const s = this.board.style;
        if (this.board.tool === 'highlighter') this.board.setStyle({ highlighterSize: Math.max(8, Math.min(60, s.highlighterSize + (up ? 4 : -4))) });
        else if (this.board.tool === 'eraser') this.board.setStyle({ eraserSize: Math.max(8, Math.min(120, s.eraserSize + (up ? 8 : -8))) });
        else this.board.setStyle({ penSize: Math.max(1, Math.min(24, s.penSize + (up ? 1 : -1))) });
      } else if (k.startsWith('arrow') && this.board.selected().length) {
        const d = e.shiftKey ? 20 : 2;
        this.board.nudge(k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0);
        e.preventDefault();
      } else if (TOOL_KEYS[k] && !e.shiftKey) {
        this.board.setTool(TOOL_KEYS[k] as Tool);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key.toLowerCase() === 'q' && qDown) {
        qDown = false;
        this.listener.stop();
      }
    });
  }

  showShortcuts() {
    const d = dialog('Shortcuts and things to say', { wide: true });
    const rows: [string, string][] = [
      ['Select / move', 'V'],
      ['Move around (or hold Space)', 'H'],
      ['Pen', 'P'],
      ['Highlighter', 'I'],
      ['Eraser', 'E'],
      ['Line / arrow', 'L / A'],
      ['Rectangle / ellipse / triangle', 'R / O / Y'],
      ['Text / sticky note', 'T / N'],
      ['Laser pointer', 'K'],
      ['Maths (LaTeX)', 'M'],
      ['Plot a graph', 'G'],
      ['Pen size smaller / bigger', '[ / ]'],
      ['Undo / redo', `${modKey}+Z / ${modKey}+Shift+Z`],
      ['Copy / paste / duplicate', `${modKey}+C / ${modKey}+V / ${modKey}+D`],
      ['Select all', `${modKey}+A`],
      ['Delete selection', 'Delete'],
      ['Nudge selection', 'Arrow keys'],
      ['Zoom in / out / 100%', `${modKey}+ + / − / 0`],
      ['Fit to content', 'Shift+1'],
      ['Previous / next page', 'PgUp / PgDn'],
      ['Hold to talk to the tutor', 'Q'],
      ['Stop the tutor / deselect', 'Esc'],
      ['Export page as PNG', `${modKey}+E`],
      ['Snap a rough shape neat', 'Hold the pen still'],
      ['Straight lines / perfect squares', 'Shift while drawing a shape'],
    ];
    const said: [string, string][] = [
      ['Say maths to the tutor', '“solve x squared minus four equals zero”'],
      ['Put maths on the board', '“write y equals two x plus one”'],
      ['Say your working, line by line', '“start writing” … “stop writing”'],
      ['Undo / remove the last thing', '“undo” / “rub that out”'],
      ['Pages', '“new page” / “next page” / “previous page”'],
      ['Zoom', '“zoom in” / “zoom out” / “show everything”'],
      ['Tools and colours', '“eraser” / “pen” / “red pen”'],
      ['Handwriting to typed maths', '“turn on instant maths”'],
      ['Convert what you\'ve written', '“convert my writing”'],
      ['Hear the last maths read out', '“read it out”'],
    ];
    const grid = (list: [string, string][], kbd: boolean) =>
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:4px 28px' },
        list.map(([a, b]) => h('div', { style: 'display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--border);font-size:14px' }, h('span', null, a), h('span', kbd ? { class: 'kbd' } : { style: 'color:var(--text-2);text-align:right' }, b))));
    d.body.append(
      h('h3', { style: 'margin:0 0 6px;font-size:15px' }, 'Things you can say'),
      h('p', { style: 'margin:0 0 8px;font-size:13.5px;color:var(--text-2)' }, 'Press Talk (or hold Q), or turn on Hands-free, then say:'),
      grid(said, false),
      h('h3', { style: 'margin:18px 0 6px;font-size:15px' }, 'Keyboard shortcuts'),
      grid(rows, true),
    );
    d.foot.remove();

  }

  /** Whether any handwriting on the board is selected (used by the convert tool). */
  get hasInkSelected() {
    return this.board.selected().some((o) => o instanceof InkStroke);
  }

  /** Maths/graph objects are editable on double-click; expose for tests. */
  get editable() {
    return this.board.canvas.getObjects().filter((o) => o instanceof MathObject || o instanceof GraphObject).length;
  }
}
