/** Downloads of model files, kept in the browser's Cache Storage so they download only once. */
const CACHE = 'learnboard-models-v1';

/** What to tell people when a download is blocked ("Failed to fetch" means nothing to anyone). */
export const BLOCKED_MESSAGE =
  "Couldn't download it. Something is blocking the download: often school or work Wi-Fi, or an ad blocker. " +
  "Try pausing your blocker for this site, or another network (a phone hotspot works), then try again.";

/** Hex SHA-256 of some bytes (the file's fingerprint). */
export async function sha256Hex(buf: ArrayBuffer | Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface FetchOptions {
  /** Other places with the same file, tried first (the site's own copy works on networks that block the original). */
  mirrors?: string[];
  /** The file's known fingerprint: anything else is refused, so a tampered or broken file is never used. */
  sha256?: string;
}

async function download(src: string, onProgress?: (loaded: number, total: number) => void): Promise<Uint8Array | number> {
  let res: Response;
  try {
    res = await fetch(src);
  } catch {
    return 0; // blocked or offline
  }
  if (!res.ok || !res.body) return res.status || 0;
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
      loaded += value.length;
      onProgress?.(loaded, total);
    }
  } catch {
    return 0; // cut off part way
  }
  const buf = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) {
    buf.set(p, o);
    o += p.length;
  }
  return buf;
}

/** Download `url` once and keep it (stored under `url`, wherever it actually came from). */
export async function cachedFetch(url: string, onProgress?: (loaded: number, total: number) => void, opts: FetchOptions = {}): Promise<ArrayBuffer> {
  const cache = 'caches' in self ? await caches.open(CACHE) : null;
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  let status = 0;
  let mismatch = false;
  for (const src of [...(opts.mirrors ?? []), url]) {
    const got = await download(src, onProgress);
    if (typeof got === 'number') {
      status = got || status;
      continue;
    }
    if (opts.sha256 && (await sha256Hex(got)) !== opts.sha256) {
      mismatch = true; // not the file we expect: never use it
      continue;
    }
    await cache?.put(url, new Response(got as unknown as BodyInit, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
    return got.buffer as ArrayBuffer;
  }
  if (mismatch) throw new Error("The download didn't match the file it should be, so it wasn't used. Please try again later.");
  throw new Error(status ? `Download failed (error ${status}). Please try again later.` : BLOCKED_MESSAGE);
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
