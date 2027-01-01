// Life Bot offline support.
// Bump VERSION on every release, and add any new app files to SHELL.
const VERSION = 'lifebot-v34';
// Pictures and the card reader, kept across releases (cache-first).
const MEDIA = 'pokedex-media-v1';
const SHELL = [
  './', './index.html', './manifest.json',
  './core/app.js', './core/ui.js', './core/store.js', './core/styles.css', './core/cloud.js', './core/sync.js', './core/pond.js', './core/pond.css', './core/sound.js', './core/firebase-config.js',
  './apps/registry.js',
  './apps/spare/index.js', './apps/spare/spare.css',
  './apps/pokedex/index.js', './apps/pokedex/scan.js', './apps/pokedex/pokedex.css', './apps/pokedex/dex.json',
  './apps/content/index.js', './apps/content/content.css',
  './apps/quest/index.js', './apps/quest/program.js', './apps/quest/quest.css',
  './apps/year/index.js', './apps/year/year.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('lifebot-') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts: cache first, they never change.
  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); return res;
    })));
    return;
  }

  // Pokémon sprites (GitHub), card pictures (TCGdex) and the card reader (jsDelivr): cache first.
  // Only readable (CORS) responses are kept; opaque ones would eat storage quota.
  if ((url.hostname === 'raw.githubusercontent.com' && url.pathname.startsWith('/PokeAPI/sprites/')) || url.hostname === 'assets.tcgdex.net' || url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.open(MEDIA).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok && res.type !== 'opaque') c.put(req, res.clone());
      return res;
    }))));
    return;
  }

  // Our own files: network first so updates arrive, cache when offline.
  // cache: 'no-cache' makes the browser check with GitHub every time instead of reusing a copy
  // from its own HTTP cache (GitHub Pages lets browsers keep files for 10 minutes).
  if (url.origin === self.location.origin && url.pathname.startsWith(new URL(self.registration.scope).pathname)) {
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html'))));
  }
});
