'use strict';
const CACHE = 'tonfang-2.4.0';
const FILES = ['./', 'index.html', 'style.css', 'ui.js', 'app.js', 'board.js', 'link.js', 'record.js', 'free.js', 'encoder.js', 'lame.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Nur eigene alte Caches löschen: andere Apps teilen sich dieselbe github.io-Adresse
  for (const k of await caches.keys()) if (/^tonfang-\d/.test(k) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/teilen')) return e.respondWith(receive(e.request));
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Immer beim Server nachfragen, damit nie alte und neue Dateien gemischt werden
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(url.origin + url.pathname, k))); }
    return r;
  }).catch(async () => (await (await caches.open(CACHE)).match(url.origin + url.pathname)) || Response.error()));
});
// Knöpfe der Wiedergabe-Benachrichtigung an die App weitergeben
self.addEventListener('notificationclick', e => {
  if (e.notification.tag !== 'tonfang-wiedergabe') return;
  e.waitUntil((async () => {
    const all = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => c.url.startsWith(self.registration.scope));
    if (e.action && all.length) return all.forEach(c => c.postMessage({ wiedergabe: e.action }));
    e.notification.close();
    if (!e.action) return all.length ? all[0].focus() : self.clients.openWindow('./');
  })());
});
async function receive(req) {
  try {
    const f = (await req.formData()).get('datei');
    if (f && f.size) {
      const c = await caches.open('tonfang-geteilt');
      await c.put('datei', new Response(f, { headers: { 'X-Name': encodeURIComponent(f.name || 'Ton') } }));
    }
  } catch (err) {}
  return Response.redirect('./?geteilt=1', 303);
}
