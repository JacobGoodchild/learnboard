import { uid } from '../core/events';
import { db, saveAsset } from './db';
import type { Lesson } from './lesson';

/**
 * Lessons as single files: the lesson plus every image/PDF page it uses, so a lesson can be
 * backed up or moved to another computer.
 */
const FORMAT = 'learnboard-lesson';

interface LessonFile {
  format: typeof FORMAT;
  version: 1;
  lesson: Lesson;
  assets: Record<string, string>;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function assetIdsIn(lesson: Lesson): string[] {
  const ids = new Set<string>();
  for (const p of lesson.pages) for (const m of p.json.matchAll(/"assetId":"([^"]+)"/g)) ids.add(m[1]);
  return [...ids];
}

export async function lessonToFile(lesson: Lesson): Promise<Blob> {
  const assets: Record<string, string> = {};
  for (const id of assetIdsIn(lesson)) {
    const blob = await db.get<Blob>('assets', id);
    if (blob) assets[id] = await blobToDataUrl(blob);
  }
  const file: LessonFile = { format: FORMAT, version: 1, lesson, assets };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

/** Read a lesson file and store it (as a new lesson, so nothing existing is overwritten). */
export async function lessonFromFile(file: Blob): Promise<Lesson> {
  let data: LessonFile;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("That file isn't a learnboard lesson.");
  }
  if (data?.format !== FORMAT || !data.lesson || !Array.isArray(data.lesson.pages)) {
    throw new Error("That file isn't a learnboard lesson.");
  }
  for (const [id, url] of Object.entries(data.assets ?? {})) {
    const blob = await (await fetch(url)).blob();
    await saveAsset(id, blob);
  }
  const lesson: Lesson = { ...data.lesson, id: uid('l'), updatedAt: Date.now() };
  lesson.pageIndex = Math.min(Math.max(0, lesson.pageIndex | 0), lesson.pages.length - 1);
  lesson.chat ??= [];
  lesson.elapsed ??= 0;
  return lesson;
}
