// True Roll offline copy. Every file of a version is saved together, so a page never runs with another version's scripts.
// VERSION is filled in by build.py from the files' contents.
const VERSION = 'true-roll-af94b975ed';
const FILES = ["./", "index.html", "style.css", "app.js", "physics.js", "scene.js", "game.js", "lib/three.min.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-latin-500-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "fonts/barlow-latin-700-normal.woff2", "courses/0.jpg", "courses/1.jpg", "courses/2.jpg", "courses/3.jpg", "courses/4.jpg", "courses/5.jpg", "courses/6.jpg"];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('true-roll-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
