import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

/**
 * Writes sw.js (the offline cache) at build time. Its version comes from the built file names,
 * so every deploy gets a fresh cache and old files are cleared out. The core app files are
 * cached up front; big optional parts (AI workers, PDF reader, wasm) are cached when first used.
 */
function serviceWorker(): Plugin {
  return {
    name: 'learnboard-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).sort();
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      const big = (f: string) => /worker|\.wasm$|\.map$|pdf/.test(f) || (bundle[f] as any).code?.length > 1_500_000 || (bundle[f] as any).source?.length > 1_500_000;
      const core = files.filter((f) => !big(f) && f !== 'sw.js');
      const source = `// Generated at build time.
const CACHE = 'learnboard-${version}';
const CORE = ${JSON.stringify(['./', ...core.map((f) => './' + f)])};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('learnboard-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // models etc. are cached by the app itself
  if (req.mode === 'navigate') {
    // the page: fresh from the network when online, cached copy when offline
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./', { ignoreVary: true })),
    );
    return;
  }
  // app files have hashed names, so a cached copy is always right
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    target: ['es2022', 'safari15', 'chrome100', 'firefox100'],
    chunkSizeWarningLimit: 4000,
  },
  worker: { format: 'es' },
  plugins: [serviceWorker()],
  test: {
    environment: 'node',
  },
} as any);
