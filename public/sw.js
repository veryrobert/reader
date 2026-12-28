// Reader's service worker: keeps the app, saved articles and their audio available offline.
const SHELL = "reader-shell-v1"; // bump the names to clear old copies
const DATA = "reader-data-v2"; // articles and books: refreshed in the background, the newest kept
const SAVED = "reader-saved-v1"; // what you chose to save for offline: kept until you remove it
const SPEECH = "reader-speech-v1"; // the voice's audio and timings, which never change
const AUDIO = "reader-audio-v1";

self.addEventListener("install", () => self.skipWaiting());
// Old versions of the caches are cleared when a new worker takes over.
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA, SAVED, SPEECH, AUDIO].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

const isAudio = (url) =>
  url.pathname.endsWith(".mp3") &&
  (url.hostname.endsWith(".blob.vercel-storage.com") || url.pathname.startsWith("/api/files/") || url.pathname.startsWith("/api/audio/"));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (isAudio(url)) return event.respondWith(audio(req));
  if (url.origin !== location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon" || url.pathname === "/silence.mp3") {
    return event.respondWith(cacheFirst(req, SHELL));
  }
  // A paragraph's audio address never changes once made, so keep it (the newest few hundred).
  if (url.pathname.startsWith("/api/tts") || url.pathname.startsWith("/api/timings")) {
    return event.respondWith(cacheFirst(req, SPEECH, 600));
  }
  // An article or book opens from the saved copy at once, and is fetched again behind it, so a better
  // copy (a fixed parse, a new chapter list) shows next time. Only the most recent are kept.
  if (url.pathname.startsWith("/api/articles/") && !url.pathname.startsWith("/api/articles/preview") && !url.pathname.endsWith("/links")) {
    return event.respondWith(savedThenFresh(event, req, DATA, 60));
  }
  if (req.mode === "navigate" && !url.pathname.startsWith("/login")) {
    return event.respondWith(page(req));
  }
});

/** Keeps a cache to its newest `max` entries (a cache lists them oldest first). */
async function trim(cache, max) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function cacheFirst(req, name, max) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const cache = await caches.open(name);
    await cache.put(req, res.clone());
    if (max) trim(cache, max);
  }
  return res;
}

async function savedThenFresh(event, req, name, max) {
  const cache = await caches.open(name);
  const saved = await caches.open(SAVED);
  const hit = (await saved.match(req)) || (await cache.match(req));
  const fresh = fetch(req).then(async (res) => {
    if (res.ok) {
      if (await saved.match(req)) await saved.put(req, res.clone());
      await cache.delete(req); // put it back at the newest end
      await cache.put(req, res.clone());
      await trim(cache, max);
    }
    return res;
  });
  if (!hit) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return hit;
}

async function networkFirst(req, name, store) {
  try {
    const res = await fetch(req);
    if (store && res.ok) (await caches.open(name)).put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await caches.match(req.url);
    if (hit) return hit;
    throw err;
  }
}

// The page comes from the network, but if that takes more than a moment, the saved copy opens instead.
async function page(req) {
  const network = fetch(req).then(async (res) => {
    if (res.ok && !res.redirected) (await caches.open(SHELL)).put("/", res.clone());
    return res;
  });
  const saved = (await caches.match(req)) || (await caches.match("/"));
  if (!saved) return network;
  const slow = new Promise((resolve) => setTimeout(() => resolve(saved), 1500));
  return Promise.race([network.catch(() => saved), slow]);
}

// Saved audio, with byte ranges: Safari asks for audio in pieces.
async function audio(req) {
  const hit = await caches.match(req.url);
  if (!hit) return fetch(req);
  const range = req.headers.get("range");
  if (!range || hit.type === "opaque") return hit;
  const buf = await hit.arrayBuffer();
  const m = /bytes=(\d+)-(\d+)?/.exec(range);
  const start = m ? Number(m[1]) : 0;
  const end = m && m[2] ? Math.min(Number(m[2]), buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      "content-type": hit.headers.get("content-type") || "audio/mpeg",
      "content-range": `bytes ${start}-${end}/${buf.byteLength}`,
      "content-length": String(end - start + 1),
      "accept-ranges": "bytes",
    },
  });
}
