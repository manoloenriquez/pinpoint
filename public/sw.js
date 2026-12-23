// Offline support. Pages: network first, then the stored copy. Hashed build files: stored copy first.
const PREFIX = 'pinpoint-';

const READY = '/__complete'; // Written last, so a cache without it was interrupted and is not trusted.

async function build() {
  const res = await fetch('/precache-manifest.json', { cache: 'no-store' });
  const { version, files } = await res.json();
  const name = PREFIX + version;
  if ((await caches.has(name)) && (await (await caches.open(name)).match(READY))) return name;
  await caches.delete(name);
  const cache = await caches.open(name);
  await cache.addAll(files);
  await cache.put(READY, new Response('ok'));
  return name;
}
// One at a time: two overlapping runs could clear each other's half-filled cache.
let running = null;
const precache = () => (running ??= build().finally(() => (running = null)));

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});

async function refresh() {
  try {
    const current = await precache();
    for (const n of await caches.keys()) if (n.startsWith(PREFIX) && n !== current) await caches.delete(n);
  } catch {
    // Offline or mid-deploy: keep what we have.
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(
      caches.match(request, { ignoreSearch: true }).then((hit) => {
        if (!hit) return fetch(request);
        // A worker script reads its start-up parameters from the #fragment of its own URL. A cached response would
        // replace that URL with the one it was stored under; a fresh Response keeps the URL that was asked for.
        return request.destination === 'worker' ? new Response(hit.body, { status: hit.status, headers: hit.headers }) : hit;
      }),
    );
    return;
  }
  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((res) => {
          // A new build ships a new manifest; pick it up in the background.
          e.waitUntil(refresh());
          return res;
        })
        .catch(async () => (await caches.match(url.pathname, { ignoreSearch: true })) || (await caches.match('/')) || Response.error()),
    );
    return;
  }
  // Client-side navigations fetch route data; when that fails Next falls back to a full page load, handled above.
  if (['/icon.svg', '/manifest.webmanifest'].includes(url.pathname)) e.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
