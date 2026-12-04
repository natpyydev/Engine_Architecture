/* Physics Engine Lab: lightweight offline service worker (GitHub Pages / browser build only).
 * - Page navigations: network-first, falling back to the cached app shell, so a new deploy is picked up
 *   whenever you are online and the lab still opens when you are not.
 * - Everything else on this origin (hashed JS / CSS, 3D code, logos, wasm, music): cache-first.
 * Bump CACHE_NAME to force every visitor to re-download the unhashed files (logos, manifest). */
const CACHE_NAME = 'physics-engine-lab-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest', './group6-logo.png', './logo.png', './mnhs-logo.png', './stem-logo.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined)))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/** Answers an audio / video Range request from a fully cached file (Safari needs real 206 responses). */
async function rangeFromCache(request, cached) {
  const buf = await cached.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') || '');
  const start = m && m[1] ? parseInt(m[1], 10) : 0;
  const end = m && m[2] ? Math.min(parseInt(m[2], 10), buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
      'Content-Length': String(end - start + 1),
    },
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // model downloads etc. use their own cache

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => {
      if (request.headers.has('range')) {
        if (hit) return rangeFromCache(request, hit);
        // Not cached yet: stream it normally and quietly store the whole file for next time
        caches.open(CACHE_NAME).then((cache) => cache.add(url.href).catch(() => undefined));
        return fetch(request);
      }
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
