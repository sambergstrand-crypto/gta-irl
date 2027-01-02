/* App shell only. API responses stay on the network (they carry the session cookie, not a key we would copy). */
const VER = "lh-shell-17";
const ASSETS = ["/", "/index.html", "/tv", "/tv.html", "/tv.css", "/tv.js", "/tv-data.js", "/app.js", "/app.css", "/missions.js", "/game.css", "/overview.js", "/overview.css", "/lib.js", "/map-style.js", "/sam3d.js", "/media.js", "/wardrobe.js", "/wardrobe.css", "/character.css", "/character.js", "/stylist.css", "/stylist.js", "/style-engine.mjs", "/world.svg", "/apple-touch-icon.png", "/vendor/maplibre/maplibre-gl.js", "/vendor/maplibre/maplibre-gl.css", "/vendor/simplewebauthn-browser.js", "/vendor/vt/pbf.js", "/vendor/vt/vector-tile.js"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(VER).then((c) => c.addAll(ASSETS)));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VER).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.headers.has("range") || e.request.method !== "GET" || u.origin !== self.location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/assets/")) return;
  e.respondWith((async () => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch(e.request, { signal: ctrl.signal });
      clearTimeout(t);
      if (res && res.ok) { const copy = res.clone(); caches.open(VER).then((c) => c.put(e.request, copy)).catch(() => {}); }
      return res;
    } catch {
      clearTimeout(t);
      const hit = await caches.match(e.request);
      if (hit) return hit;
      if (e.request.mode === "navigate") {
        const path = u.pathname;
        const page = await caches.match(path === "/tv" || path === "/jarvis" || path === "/tv.html" ? "/tv.html" : "/index.html");
        if (page) return page;
      }
      throw new Error("offline");
    }
  })());
});
