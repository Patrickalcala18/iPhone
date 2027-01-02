/* Offline shell for /app. Network first, so updates arrive right away; the cache is only a fallback.
   Only the app's own code is cached. Data lives encrypted in IndexedDB, never here. */
const CACHE = 'workspace-shell-v15';
const SHELL = ['/app', '/app.js', '/app.css', '/fx.css', '/fx.js', '/app.webmanifest', '/app-icon-180.png', '/fonts/plex-sans-latin.woff2', '/fonts/plex-sans-latin-ext.woff2', '/fonts/plex-mono-400.woff2', '/fonts/plex-mono-500.woff2',
  '/pdf.js', '/dealer.css', '/dealer.webp', '/picker-icon.png', '/chibi-dance.webp', '/chibi-still.webp', '/roulette.js', '/vendor/jspdf.umd.min.js', '/fonts/pdf/plex-sans-400.ttf', '/fonts/pdf/plex-sans-500.ttf', '/fonts/pdf/plex-sans-700.ttf', '/fonts/pdf/plex-mono-400.ttf'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const path = url.pathname === '/app.html' ? '/app' : url.pathname;
  if (!SHELL.includes(path)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(path, copy)); }
    return r;
  }).catch(() => caches.match(path)));
});
