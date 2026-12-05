// Service worker: a versioned cache-first store for the big, immutable game files (assets/: textures,
// models, audio, HDRIs; vendor/: three.js). The second start of a stage reads them from disk instead of
// the network (Quest: tens of MB). Code (src/, index.html, docs/) always comes from the network, so a
// code change is never hidden by the cache. Bump VERSION when a file under assets/ changes in place:
// the old cache is deleted on activate.
const VERSION = 'rally-assets-v1';
const CACHED = /\/(assets|vendor)\//;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.headers.has('range') || !CACHED.test(new URL(r.url).pathname) || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION), hit = await c.match(r);
    if (hit) return hit;
    const res = await fetch(r);
    if (res.ok && res.status === 200) c.put(r, res.clone()).catch(() => { /* quota: serve uncached */ });
    return res;
  })());
});
