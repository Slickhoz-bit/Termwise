// Offline support for the website version. Fresh files when the network answers within 3 s, the cached copy otherwise.
// CI stamps CACHE with the run number on every release, so each release replaces the previous cache.
const CACHE = "termwise-v29940015";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // A server error (e.g. a GitHub Pages outage) counts as no network, so the cached app is shown instead.
  const net = fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); return r; }
    if (r.status >= 500) return caches.match(req).then(c => c || (req.mode === "navigate" ? caches.match("index.html") : null)).then(c => c || r);
    return r; });
  const cached = () => caches.match(req).then(r => r || (req.mode === "navigate" ? caches.match("index.html") : undefined));
  const slow = new Promise(res => setTimeout(res, 3000)).then(cached);
  e.respondWith(Promise.race([net.catch(cached), slow.then(r => r || net)]).then(r => r || net));
});
