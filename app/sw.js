// Pulse offline cache: the app keeps working without internet once installed.
const CACHE = "pulse-v3";
const SHELL = ["./", "./index.html", "./config.js", "./privacy.html", "./terms.html", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(
    [...SHELL, "./vendor/supabase.js"].map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // ads, fonts, APIs go straight to the network
  if (u.pathname.startsWith("/api")) return;
  if (e.request.mode === "navigate") { // pages: always the live version; cached copy only when offline
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request).then((m) => m || caches.match("./app.html")).then((m) => m || caches.match("./index.html"))));
    return;
  }
  // Network first (so updates arrive), cache as the offline fallback
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match("./index.html"))));
});
