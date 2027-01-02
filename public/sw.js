// Hardened Service Worker for ABLB Hourly Production PWA
// Prevents "Can't connect to the site" on slow/offline mobile networks and speeds up repeat opens.
const CACHE_NAME = 'ablb-prod-shell-v16';
const CORE_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/logo.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>ABLB Prod — Reconnecting</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #090807; color: #f8e5b5; font-family: system-ui, -apple-system, sans-serif; padding: 24px; text-align: center; }
    .card { max-width: 360px; background: #141210; border: 1px solid rgba(212,175,55,0.35); border-radius: 18px; padding: 28px 22px; }
    img { width: 96px; height: auto; border-radius: 10px; background: #fff; padding: 6px; margin-bottom: 14px; }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 13px; color: #cbd5e1; margin: 0 0 18px; line-height: 1.5; }
    button { background: linear-gradient(135deg, #d4af37, #b58d1e); color: #090807; border: none; border-radius: 10px; padding: 11px 22px; font-weight: 700; font-size: 14px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <img src="/logo.png" alt="Aditya Birla Lifestyle Brands" />
    <h1>Connection Delayed</h1>
    <p>Could not reach the live server right now. Check your mobile data or Wi-Fi and tap Retry.</p>
    <button onclick="location.reload()">Retry</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          CORE_ASSETS.map((asset) =>
            cache.add(new Request(asset, { cache: 'reload' })).catch(() => { }),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Network timeout')), ms);
    fetch(request)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never intercept Firebase / Firestore / Google APIs or external origins
  if (url.origin !== self.location.origin) return;
  // Let browser handle service worker updates directly
  if (url.pathname === '/sw.js') return;

  // Navigation requests: network-first with 6s timeout -> cached shell -> offline HTML
  if (req.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(req, 6000)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', clone)).catch(() => { });
          }
          return res;
        })
        .catch(async () => {
          const cached = (await caches.match(req)) || (await caches.match('/'));
          if (cached) return cached;
          return new Response(OFFLINE_FALLBACK_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }),
    );
    return;
  }

  // Immutable Vite-hashed bundles: cache-first for instant mobile startup
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => { });
          }
          return res;
        });
      }),
    );
    return;
  }

  // Other same-origin assets (icons, manifest): stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => { });
          }
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    }),
  );
});
