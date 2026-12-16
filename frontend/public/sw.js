// Ludo Arena service worker: makes the site installable as an app and loads it fast.
// Pages are always fetched fresh (so every deploy shows up right away) and only fall back to
// the cached copy when offline. Hashed build files and sounds never change, so they come
// from the cache. The game server (API + live connection) is never touched.
// Every build gets its own cache (vite.config.js fills in the id); older ones are deleted on activate.
const CACHE = "ludo-arena-__BUILD__";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;

  if (req.mode === "navigate") {                       // the page itself: network first
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: "no-store" });
        (await caches.open(CACHE)).put("/", fresh.clone());
        return fresh;
      } catch {
        return (await caches.match("/")) || Response.error();
      }
    })());
    return;
  }

  if (/^\/(assets|sounds|icons)\//.test(url.pathname)) {  // never-changing files: cache first
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    })());
  }
});
