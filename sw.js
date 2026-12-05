const CACHE_NAME = "ppki-bahang-v1";
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(["./", "./index.html", "./manifest.json"])));
});
self.addEventListener("fetch", e => {
  if (e.request.url.includes("script.google.com")) return;
  e.respondWith(caches.match(e.request).then(res => res || fetch(e.request)));
});
