/* JACKED v3 — service worker propriu (scope: folderul v3/). Cache separat de v1 și v2. */
const CACHE = "jacked3-v1";
const ASSETS = [
  "./",
  "index.html",
  "styles.css",
  "data.js",
  "videos.js",
  "engine.js",
  "ui.js",
  "app.js",
  "manifest.webmanifest",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-180.png",
  "assets/icon-maskable-512.png",
  "assets/barlow-500-latin.woff2",
  "assets/barlow-500-latin-ext.woff2",
  "assets/barlow-600-latin.woff2",
  "assets/barlow-600-latin-ext.woff2",
  "assets/barlow-700-latin.woff2",
  "assets/barlow-700-latin-ext.woff2"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k.startsWith("jacked3-v") && k !== CACHE).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

// stale-while-revalidate: răspuns instant din cache, actualizare în fundal pentru următoarea deschidere
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return; // YouTube etc. merg direct la rețea
  const net = caches.open(CACHE).then(c => fetch(e.request, e.request.mode === "navigate" ? undefined : { cache: "no-cache" }).then(res => {
    if (res.ok && res.type === "basic") return c.put(e.request, res.clone()).then(() => res, () => res);
    return res;
  }));
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || net));
});
