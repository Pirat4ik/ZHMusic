const CACHE_NAME = 'zhmusic-v6';
const ART_CACHE = 'zhmusic-lockart';
const ASSETS = ['./', './index.html', './manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== ART_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function artKey(id) {
  return new URL('./lockscreen-art.jpg?v=' + id, self.registration.scope).href;
}

// Картинка хранится в Cache API, а не в памяти: iOS часто усыпляет воркер, и память пропадает.
self.addEventListener('message', (e) => {
  const data = e.data;
  if (!data || data.type !== 'SET_LOCK_ART' || !data.blob) return;
  const port = e.ports && e.ports[0];
  e.waitUntil((async () => {
    try {
      const cache = await caches.open(ART_CACHE);
      await cache.put(artKey(data.id), new Response(data.blob, {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }
      }));
      const keys = await cache.keys();
      if (keys.length > 10) {
        for (const k of keys.slice(0, keys.length - 10)) await cache.delete(k);
      }
      if (port) port.postMessage({ ok: true });
    } catch (_) {
      if (port) port.postMessage({ ok: false });
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.pathname.endsWith('/lockscreen-art.jpg')) {
    e.respondWith((async () => {
      const cache = await caches.open(ART_CACHE);
      const hit = await cache.match(artKey(url.searchParams.get('v') || ''));
      if (hit) return hit;
      const keys = await cache.keys();
      if (keys.length) return cache.match(keys[keys.length - 1]);
      return new Response('', { status: 404 });
    })());
    return;
  }

  const isNav = req.mode === 'navigate' || req.url.endsWith('/') || req.url.endsWith('index.html');
  if (isNav) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }
  e.respondWith(caches.match(req).then((cached) => cached || fetch(req)));
});
