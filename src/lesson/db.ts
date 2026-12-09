/** Minimal IndexedDB wrapper for lessons and binary assets (images, PDF pages). */

const DB_NAME = 'learnboard';
const VERSION = 1;
let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('lessons')) db.createObjectStore('lessons', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const db = {
  get: <T>(store: string, key: IDBValidKey) => tx<T>(store, 'readonly', (s) => s.get(key) as IDBRequest<T>),
  put: (store: string, value: unknown, key?: IDBValidKey) => tx(store, 'readwrite', (s) => s.put(value, key)),
  delete: (store: string, key: IDBValidKey) => tx(store, 'readwrite', (s) => s.delete(key)),
  all: <T>(store: string) => tx<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>),
};

/* ---------------- assets ---------------- */

const urls = new Map<string, string>();
// Kept in memory too, so images still work (and still go into lesson files) when the browser
// won't let us store anything, as in some private browsing modes.
const blobs = new Map<string, Blob>();

export async function saveAsset(id: string, blob: Blob): Promise<string> {
  blobs.set(id, blob);
  await db.put('assets', blob, id).catch((err) => console.warn('could not store image', err));
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

export async function getAsset(id: string): Promise<Blob | undefined> {
  return blobs.get(id) ?? (await db.get<Blob>('assets', id).catch(() => undefined));
}

export async function assetUrl(id: string): Promise<string | null> {
  if (urls.has(id)) return urls.get(id)!;
  const blob = await getAsset(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

/** Point every image in a page JSON at a fresh object URL for its stored asset. */
export async function hydrateAssets(json: string): Promise<string> {
  if (!json.includes('assetId')) return json;
  const data = JSON.parse(json);
  const visit = async (objs: any[]) => {
    for (const o of objs) {
      if (o.assetId) {
        const url = await assetUrl(o.assetId);
        if (url) o.src = url;
      }
      if (Array.isArray(o.objects)) await visit(o.objects);
    }
  };
  await visit(data.objects ?? []);
  return JSON.stringify(data);
}
