/** Downloads of model files, kept in the browser's Cache Storage so they download only once. */
const CACHE = 'learnboard-models-v1';

/** What to tell people when a download is blocked ("Failed to fetch" means nothing to anyone). */
export const BLOCKED_MESSAGE =
  "Couldn't download it. Something is blocking the download: often school or work Wi-Fi, or an ad blocker. " +
  "Try pausing your blocker for this site, or another network (a phone hotspot works), then try again.";

/**
 * Download `url` once and keep it. `mirrors` are tried first (the site's own copy, which works on
 * networks that block the original host); the file is stored under `url` either way.
 */
export async function cachedFetch(url: string, onProgress?: (loaded: number, total: number) => void, mirrors: string[] = []): Promise<ArrayBuffer> {
  const cache = 'caches' in self ? await caches.open(CACHE) : null;
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  let res: Response | null = null;
  let status = 0;
  for (const src of [...mirrors, url]) {
    try {
      const r = await fetch(src);
      if (r.ok && r.body) {
        res = r;
        break;
      }
      status = r.status;
    } catch {
      /* blocked or offline: try the next place */
    }
  }
  if (!res || !res.body) throw new Error(status ? `Download failed (error ${status}). Please try again later.` : BLOCKED_MESSAGE);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const buf = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) {
    buf.set(p, o);
    o += p.length;
  }
  await cache?.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return buf.buffer;
}

export async function isCached(urls: string[]): Promise<boolean> {
  if (!('caches' in self)) return false;
  const cache = await caches.open(CACHE);
  for (const u of urls) if (!(await cache.match(u))) return false;
  return true;
}

export async function uncache(urls: string[]) {
  if (!('caches' in self)) return;
  const cache = await caches.open(CACHE);
  for (const u of urls) await cache.delete(u);
}
