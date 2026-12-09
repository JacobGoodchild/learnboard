import { Emitter, uid } from '../core/events';
import type { Background } from '../board/paper';
import { db } from './db';

export interface Page {
  id: string;
  json: string;
  background: Background;
  thumb?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'tutor' | 'system';
  text: string;
  at: number;
}

export interface Lesson {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pages: Page[];
  pageIndex: number;
  chat: ChatMessage[];
  /** Seconds the lesson timer has run. */
  elapsed: number;
  ended?: boolean;
  summary?: string;
}

export interface LessonMeta {
  id: string;
  title: string;
  updatedAt: number;
  pages: number;
  thumb?: string;
}

const EMPTY = '{"objects":[]}';
const CURRENT_KEY = 'lb.currentLesson';

export function newPage(background: Background): Page {
  return { id: uid('p'), json: EMPTY, background };
}

export function newLesson(background: Background, title = 'Untitled lesson'): Lesson {
  const now = Date.now();
  return {
    id: uid('l'),
    title,
    createdAt: now,
    updatedAt: now,
    pages: [newPage(background)],
    pageIndex: 0,
    chat: [],
    elapsed: 0,
  };
}

class LessonStore extends Emitter<{ saved: void; list: void }> {
  async load(id: string): Promise<Lesson | null> {
    try {
      return (await db.get<Lesson>('lessons', id)) ?? null;
    } catch {
      return null;
    }
  }

  async loadCurrent(): Promise<Lesson | null> {
    const id = localStorage.getItem(CURRENT_KEY);
    return id ? this.load(id) : null;
  }

  setCurrent(id: string) {
    localStorage.setItem(CURRENT_KEY, id);
  }

  async save(lesson: Lesson) {
    lesson.updatedAt = Date.now();
    try {
      await db.put('lessons', lesson);
      this.setCurrent(lesson.id);
      this.emit('saved');
    } catch (e) {
      console.warn('Autosave failed', e);
      throw e;
    }
  }

  async list(): Promise<LessonMeta[]> {
    try {
      const all = await db.all<Lesson>('lessons');
      return all
        .map((l) => ({ id: l.id, title: l.title, updatedAt: l.updatedAt, pages: l.pages.length, thumb: l.pages[0]?.thumb }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }

  async remove(id: string) {
    await db.delete('lessons', id);
    this.emit('list');
  }
}

export const lessons = new LessonStore();
