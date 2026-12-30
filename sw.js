// Сначала сеть (с проверкой свежести, мимо кэша браузера), кэш — на случай работы без сети
const CACHE = "volt-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then((r) => {
        const copy = r.clone();
        const u = new URL(e.request.url); // без «?…»: иначе каждая открытая книга добавляла бы копию страницы вьювера
        caches.open(CACHE).then((c) => c.put(u.origin + u.pathname, copy));
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
