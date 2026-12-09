import { ChartSpline, FilePlus2, FileText, Trash2, Atom, Download, Upload, PencilLine } from 'lucide';
import { richText } from '../math/tex';
import { lessonFromFile, lessonToFile } from '../lesson/transfer';
import { downloadUrl, pickFile, safeName } from './files';
import { settings } from '../core/settings';
import { lessons, newLesson, type Lesson } from '../lesson/lesson';
import { h, icon, clear } from '../ui/dom';
import { confirmDialog, dialog, toast } from '../ui/overlays';
import type { Room } from './room';
import { GraphObject } from '../board/objects';

interface Template {
  id: string;
  title: string;
  description: string;
  icon: any;
  build: (room: Room) => Promise<void>;
}

const TEMPLATES: Template[] = [
  {
    id: 'blank',
    title: 'Blank lesson',
    description: 'A fresh squared page.',
    icon: FilePlus2,
    build: async (room) => {
      await room.openLesson(newLesson(settings.get('defaultBackground')), true);
    },
  },
  {
    id: 'paper',
    title: 'Past paper question',
    description: 'Start from a PDF or picture of a question.',
    icon: FileText,
    build: async (room) => {
      await room.openLesson(newLesson('plain', 'Past paper practice'), true);
      await room.insertFile();
    },
  },
  {
    id: 'graphs',
    title: 'Graph sketching',
    description: 'Graph paper with a large set of axes.',
    icon: ChartSpline,
    build: async (room) => {
      await room.openLesson(newLesson('graph', 'Graph sketching'), true);
      const g = new GraphObject({ left: 520, top: 360, width: 760, height: 560, xMin: -6, xMax: 6, yMin: -5, yMax: 5, showGrid: false, axisColor: room.board.paper === 'dark' ? '#eef1f5' : '#1d2433' });
      room.board.add(g);
      room.board.fitToContent(false);
    },
  },
  {
    id: 'trig',
    title: 'Trigonometry',
    description: 'The unit circle animation, ready to go.',
    icon: Atom,
    build: async (room) => {
      await room.openLesson(newLesson('plain', 'Trigonometry'), true);
      room.insertAnimation('unit-circle');
      room.board.canvas.discardActiveObject();
      room.board.setTool('pen');
    },
  },
  {
    id: 'practice',
    title: 'Practice questions',
    description: 'The tutor sets questions and marks your answers. Works without AI.',
    icon: PencilLine,
    build: async (room) => {
      await room.openLesson(newLesson('squares', 'Practice'), true, false);
      room.board.setTool('pen');
      room.tutor.ask('Give me a practice question');
    },
  },
];

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export async function openLessons(room: Room) {
  await room.save();
  const d = dialog('Lessons', { wide: true });
  const list = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px' });
  const render = async () => {
    clear(list);
    const all = await lessons.list();
    if (room.saveBlocked) {
      list.append(h('div', { class: 'note warn', style: 'grid-column:1/-1;display:flex;align-items:center;gap:10px' },
        h('span', { style: 'flex:1' }, "This browser isn't letting learnboard save lessons, so they'll be lost when you close the tab. Save this one as a file to keep it."),
        h('button', { class: 'btn', onclick: () => void room.downloadLessonFile() }, icon(Download, 16), 'Save as file')));
    } else if (!all.length) {
      list.append(h('div', { style: 'grid-column:1/-1;color:var(--text-2);font-size:14px' }, 'Nothing saved yet.'));
    }
    for (const l of all) {
      const current = l.id === room.lesson.id;
      const card = h('div', {
        style: `border:1.5px solid ${current ? 'var(--accent)' : 'var(--border)'};border-radius:12px;overflow:hidden;background:var(--surface);display:flex;flex-direction:column`,
      },
        h('button', {
          style: `height:110px;border:0;padding:0;background:var(--surface-2) ${l.thumb ? `url(${l.thumb}) center/cover` : ''}`,
          'aria-label': `Open ${l.title}`,
          onclick: async () => {
            const full = await lessons.load(l.id);
            if (full) await room.openLesson(full);
            d.close();
          },
        }),
        h('div', { style: 'padding:9px 10px;display:flex;align-items:center;gap:6px' },
          h('div', { style: 'flex:1;min-width:0' },
            h('div', { style: 'font-weight:650;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, l.title),
            h('div', { style: 'font-size:12.5px;color:var(--text-2)' }, `${current ? 'Open now · ' : ''}${l.pages} page${l.pages === 1 ? '' : 's'} · ${ago(l.updatedAt)}`)),
          h('button', {
            class: 'icon-btn', 'aria-label': 'Save lesson as a file', 'data-tip': 'Save as a file',
            onclick: async () => {
              const full = current ? room.lesson : await lessons.load(l.id);
              if (!full) return;
              const url = URL.createObjectURL(await lessonToFile(full));
              downloadUrl(url, `${safeName(full.title)}.learnboard.json`);
              setTimeout(() => URL.revokeObjectURL(url), 10000);
            },
          }, icon(Download, 16)),
          !current && h('button', {
            class: 'icon-btn', 'aria-label': 'Delete lesson', 'data-tip': 'Delete',
            onclick: async () => {
              if (await confirmDialog('Delete lesson?', `“${l.title}” will be deleted from this browser.`, 'Delete', true)) {
                await lessons.remove(l.id);
                render();
              }
            },
          }, icon(Trash2, 16))),
      );
      list.append(card);
    }
  };
  const templates = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin-bottom:22px' },
    TEMPLATES.map((t) => h('button', {
      class: 'anim-card', style: 'padding:12px;display:flex;gap:10px;align-items:flex-start',
      onclick: async () => {
        d.close();
        await t.build(room);
      },
    }, h('span', { class: 'brand-mark', style: 'flex:none;width:32px;height:32px' }, icon(t.icon, 17)),
      h('span', null, h('div', { class: 't' }, t.title), h('div', { class: 'd' }, t.description)))));
  d.body.append(
    h('div', { class: 'menu-title', style: 'padding:0 0 8px' }, 'Start a new lesson'),
    templates,
    h('div', { style: 'display:flex;align-items:center;gap:8px;padding:0 0 8px' },
      h('div', { class: 'menu-title', style: 'padding:0;flex:1' }, 'Your lessons (saved in this browser)'),
      h('button', {
        class: 'btn', onclick: async () => {
          const f = await pickFile('.json,application/json');
          if (!f) return;
          try {
            const lesson = await lessonFromFile(f);
            await lessons.save(lesson).catch(() => {}); // if storage is blocked, the room says so
            d.close();
            await room.openLesson(lesson);
            toast(`Opened “${lesson.title}”`);
          } catch (e) {
            toast((e as Error).message);
          }
        },
      }, icon(Upload, 16), 'Open a lesson file')),
    list,
  );
  d.foot.remove();
  render();
}

export async function openSummary(room: Room) {
  const L: Lesson = room.lesson;
  room.updateThumb();
  const d = dialog('Lesson summary', { wide: true });
  const mins = L.elapsed < 60 ? '< 1' : String(Math.round(L.elapsed / 60));
  const userMsgs = L.chat.filter((m) => m.role === 'user').length;
  const tutorMsgs = L.chat.filter((m) => m.role === 'tutor').length;
  const stat = (n: string | number, label: string) =>
    h('div', { style: 'flex:1;background:var(--surface-2);border:1px solid var(--border);border-radius:12px;padding:12px 14px' },
      h('div', { style: 'font-size:24px;font-weight:700;letter-spacing:-0.02em' }, String(n)),
      h('div', { style: 'font-size:13px;color:var(--text-2);font-weight:550' }, label));
  const summaryText = h('div', { class: 'note', style: 'margin-top:14px' }, 'Writing a summary…');
  const thumbs = h('div', { style: 'display:flex;gap:8px;overflow-x:auto;margin-top:14px;padding-bottom:4px' },
    L.pages.map((p, i) => h('div', { style: `flex:none;width:150px;height:100px;border-radius:9px;border:1px solid var(--border);background:var(--surface-2) ${p.thumb ? `url(${p.thumb}) center/cover` : ''};position:relative` },
      h('span', { class: 'kbd', style: 'position:absolute;left:6px;bottom:6px' }, `Page ${i + 1}`))));
  d.body.append(
    h('div', { class: 'row', style: 'gap:10px' }, stat(`${mins} min`, 'Lesson length'), stat(L.pages.length, L.pages.length === 1 ? 'Page' : 'Pages'), stat(userMsgs, 'Things you said'), stat(tutorMsgs, 'Tutor replies')),
    thumbs,
    summaryText,
  );
  d.foot.append(
    h('button', { class: 'btn', onclick: () => { d.close(); room.exportPdf(true); } }, 'Download notes (PDF)'),
    h('button', { class: 'btn', onclick: () => downloadTranscript(L) }, 'Download transcript'),
    h('button', { class: 'btn', onclick: () => { L.ended = false; d.close(); } }, 'Keep going'),
    h('button', { class: 'btn primary', onclick: async () => { d.close(); await openLessons(room); } }, 'New lesson'),
  );
  try {
    const history = L.chat.filter((m) => m.role !== 'system').map((m) => ({ role: m.role as 'user' | 'tutor', text: m.text }));
    const text = room.tutor.brain.summarise ? await room.tutor.brain.summarise(history) : '';
    if (text) summaryText.innerHTML = richText(text);
    else summaryText.textContent = 'No summary available for this tutor.';
    L.summary = text;
    room.save();
  } catch {
    summaryText.textContent = 'The summary could not be written.';
  }
}

/** The lesson's chat as a plain text file (maths stays as LaTeX between $ signs). */
export function transcriptText(L: Lesson): string {
  const when = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const lines = [`${L.title}`, new Date(L.createdAt).toLocaleString(), ''];
  if (L.summary) lines.push('Summary', L.summary, '');
  for (const m of L.chat) {
    const who = m.role === 'user' ? 'You' : m.role === 'tutor' ? 'Tutor' : 'Note';
    lines.push(`[${when(m.at)}] ${who}: ${m.text.trim()}`, '');
  }
  return lines.join('\n');
}

function downloadTranscript(L: Lesson) {
  const url = URL.createObjectURL(new Blob([transcriptText(L)], { type: 'text/plain;charset=utf-8' }));
  downloadUrl(url, `${safeName(L.title)}-transcript.txt`);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
