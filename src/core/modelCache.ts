/** Downloads of model files, kept in the browser's Cache Storage so they download only once. */
const CACHE = 'learnboard-models-v1';

export async function cachedFetch(url: string, onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const cache = 'caches' in self ? await caches.open(CACHE) : null;
  const hit = await cache?.match(url);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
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
