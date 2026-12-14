/* JuRuski service worker: works offline, picks up updates when online */
const CACHE = 'juruski-1.6.1';
const SHELL = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
  'icons/star-192.png', 'icons/star-512.png', 'icons/star-maskable-512.png',
  'fonts/syncopate-latin-700-normal.woff2', 'fonts/tektur-latin-400-normal.woff2', 'fonts/tektur-latin-600-normal.woff2',
  'fonts/pt-sans-cyrillic-400-normal.woff2', 'fonts/pt-sans-latin-400-normal.woff2',
  'fonts/pt-sans-cyrillic-700-normal.woff2', 'fonts/pt-sans-latin-700-normal.woff2',
  'fonts/jetbrains-mono-cyrillic-400-normal.woff2', 'fonts/jetbrains-mono-latin-400-normal.woff2',
  'fonts/jetbrains-mono-cyrillic-600-normal.woff2', 'fonts/jetbrains-mono-latin-600-normal.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // dictionary lookups go straight to the network

  // fonts and icons never change: cache first
  if (url.pathname.includes('/fonts/') || url.pathname.includes('/icons/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    })));
    return;
  }

  // app files: network first (so updates show up), cache when offline or slow
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([
        fetch(req, { cache: 'no-cache' }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 3500))
      ]);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      return (await cache.match(req, { ignoreSearch: true })) ||
             (req.mode === 'navigate' ? await cache.match('index.html') : Response.error());
    }
  })());
});
