// Scope cache names to this deployment, including GitHub Pages subdirectories.
const prefix = "tanzraum:" + self.registration.scope + ":";
const version = prefix + "2";
const shell = [
  "./",
  "index.html",
  "style.css",
  "theme.js",
  "studio.js",
  "storage.js",
  "manifest.webmanifest",
  "assets/icons.js",
  "assets/inter.woff2",
  "assets/dexie.min.js",
  "assets/fflate.js",
  "assets/icon-180.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(shell)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== version) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.method !== "GET" ||
    !request.url.startsWith(self.registration.scope)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      return (
        (await cache.match(request, { ignoreSearch: true })) || fetch(request)
      );
    })(),
  );
});
