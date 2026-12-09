/* Calerie.ai offline service worker (PWA shell + offline WASM/PDF/barcode assets). */
const CACHE = 'calerie-offline-v45';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './app.css',
  './local-db.js', './local-ai.js', './local-forkcast.js',
  './core.js', './onboard.js', './home.js', './scan.js', './activity.js',
  './editor.js', './progress.js', './nutrients.js', './family.js',
  './health.js', './diet.js', './profiles.js', './settings.js',
  './plsi/index.html', './plsi/local-plsi.js',
  './vendor/sql-wasm.js', './vendor/sql-wasm.wasm',
  './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs',
  './vendor/zxing.min.js', './vendor/qrcode.js', './vendor/calerie-sync.js', './vendor/fonts/plus-jakarta-sans.woff2', './icons/icon-192.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r && r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
