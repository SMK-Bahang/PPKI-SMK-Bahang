const CACHE_NAME = "ppki-bahang-v5";
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(["./", "./index.html", "./app.js", "./manifest.json"])));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))));
});
self.addEventListener("fetch", e => {
  if (e.request.url.includes("script.google.com")) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
