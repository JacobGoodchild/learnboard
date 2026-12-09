import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Open-source notices. Every package whose code ends up in the site (main page and workers) is
 * noted while bundling, and its licence text is written to third-party-licences.txt.
 */
const bundledPackages = new Set<string>();

function packageRoot(id: string): string | null {
  const clean = id.split('?')[0].replace(/\\/g, '/');
  const i = clean.lastIndexOf('/node_modules/');
  if (i < 0) return null;
  const rest = clean.slice(i + 14).split('/');
  const name = rest[0].startsWith('@') ? rest.slice(0, 2).join('/') : rest[0];
  return clean.slice(0, i + 14) + name;
}

function noteBundled(): Plugin {
  return {
    name: 'learnboard-note-packages',
    apply: 'build',
    transform(_code, id) {
      const root = packageRoot(id);
      if (root) bundledPackages.add(root);
      return null;
    },
  };
}

function licences(): Plugin {
  return {
    name: 'learnboard-licences',
    apply: 'build',
    generateBundle() {
      const seen = new Map<string, string>();
      // direct dependencies too (fonts arrive through CSS, which isn't noted above)
      const deps = Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies ?? {});
      for (const d of deps) bundledPackages.add(join(process.cwd(), 'node_modules', d));
      for (const root of bundledPackages) {
        const pkgFile = join(root, 'package.json');
        if (!existsSync(pkgFile)) continue;
        const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
        const key = `${pkg.name}@${pkg.version}`;
        if (seen.has(key)) continue;
        const file = readdirSync(root).find((f) => /^(licen[cs]e|copying|notice)(\.|$)/i.test(f));
        const licence = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? 'see package';
        const text = file ? readFileSync(join(root, file), 'utf8').trim() : `Licence: ${licence}`;
        seen.set(key, `${key} (${licence})\n${pkg.homepage ?? ''}\n\n${text}`);
      }
      const body = [...seen.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
      const head =
        'Learnboard is built with these open-source packages. Their licences and notices follow.\n' +
        'The Inter font is under the SIL Open Font Licence 1.1. AI models and the handwriting and speech\n' +
        "models are not part of this site: they are downloaded from their publishers when you choose to\n" +
        'use them, under their own licences (shown before each download).\n';
      this.emitFile({ type: 'asset', fileName: 'third-party-licences.txt', source: [head, ...body].join('\n\n' + '-'.repeat(72) + '\n\n') });
    },
  };
}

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
  if (url.pathname.includes('/models/')) return; // the site's own copy of a model: the app caches that too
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
  worker: { format: 'es', plugins: () => [noteBundled()] },
  plugins: [noteBundled(), licences(), serviceWorker()],
  test: {
    environment: 'node',
  },
} as any);
