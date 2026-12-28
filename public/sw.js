// Reader's service worker: keeps the app, saved articles and their audio available offline.
const SHELL = "reader-shell-v1"; // bump the names to clear old copies
const DATA = "reader-data-v1";
const AUDIO = "reader-audio-v1";

self.addEventListener("install", () => self.skipWaiting());
// Old versions of the caches are cleared when a new worker takes over.
self.addEventListener("activate", (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA, AUDIO].includes(k)).map((k) => caches.delete(k))))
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
  // An article's text and a paragraph's audio address never change once made, so keep them.
  if (url.pathname.startsWith("/api/tts") || url.pathname.startsWith("/api/timings") || (url.pathname.startsWith("/api/articles/") && !url.pathname.startsWith("/api/articles/preview") && !url.pathname.endsWith("/links"))) {
    return event.respondWith(cacheFirst(req, DATA));
  }
  if (req.mode === "navigate" && !url.pathname.startsWith("/login")) {
    return event.respondWith(page(req));
  }
});

async function cacheFirst(req, name) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(name)).put(req, res.clone());
  return res;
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
