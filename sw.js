// Service worker: keeps a copy of the app's files on the phone so it opens
// even with no signal at the mountain. Database calls are never cached here —
// the app's own outbox handles those.
const CACHE = "skidays-v2";
const APP_FILES = ["./", "./index.html", "./styles.css", "./app.js", "./config.js",
                   "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_FILES)));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname.endsWith("supabase.co") || url.hostname.endsWith("supabase.in")) return;
  e.respondWith(networkFirst(req));
});

// Try the network (so you get updates), but if it's slow or down, use the saved copy after 3 seconds.
function networkFirst(req) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (res) => { if (!done && res) { done = true; resolve(res); } };
    const fromCache = () => caches.match(req, { ignoreSearch: true });

    const timer = setTimeout(async () => finish(await fromCache()), 3000);

    fetch(req)
      .then((res) => {
        if (res.ok || res.type === "opaque") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        clearTimeout(timer);
        finish(res);
      })
      .catch(async () => {
        clearTimeout(timer);
        finish((await fromCache()) || Response.error());
      });
  });
}
