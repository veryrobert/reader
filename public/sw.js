// Reader's service worker: keeps the app, saved articles and their audio available offline.
const SHELL = "reader-shell-v1";
const DATA = "reader-data-v1";
const AUDIO = "reader-audio-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const isAudio = (url) =>
  url.pathname.endsWith(".mp3") && (url.hostname.endsWith(".blob.vercel-storage.com") || url.pathname.startsWith("/api/files/"));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (isAudio(url)) return event.respondWith(audio(req));
  if (url.origin !== location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon" || url.pathname === "/silence.mp3") {
    return event.respondWith(cacheFirst(req, SHELL));
  }
  if (url.pathname.startsWith("/api/tts") || url.pathname.startsWith("/api/articles/")) {
    return event.respondWith(networkFirst(req, DATA, url.pathname.startsWith("/api/articles/")));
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

async function page(req) {
  try {
    const res = await fetch(req);
    if (res.ok && !res.redirected) (await caches.open(SHELL)).put("/", res.clone());
    return res;
  } catch (err) {
    const hit = (await caches.match(req)) || (await caches.match("/"));
    if (hit) return hit;
    throw err;
  }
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
