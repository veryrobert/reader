"use client";

import type { Article, VoiceSettings } from "./types";
import { localPosition } from "./usePlayer";

const BOOK_BLOCKS = 300; // about two hours of listening

// Offline listening. A service worker (public/sw.js) answers from these caches when there's no
// connection. "Save offline" fills them: the article, each paragraph's audio address, and the audio.

const DATA = "reader-saved-v1"; // kept: the service worker trims its own caches, never this one
const AUDIO = "reader-audio-v1";
const flag = (id: string) => `reader:offline:${id}`;

export function ttsPath(articleId: string, block: number, s: VoiceSettings) {
  const q = new URLSearchParams({ id: articleId, block: String(block), provider: s.provider, voice: s.voice });
  if (s.provider === "gemini") q.set("style", s.style);
  return `/api/tts?${q}`;
}

export function registerOffline() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (process.env.NODE_ENV !== "production") return;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

export function isDownloaded(id: string) {
  try {
    const v = localStorage.getItem(flag(id));
    if (v === "1") return true;
    // A book saves a stretch at a time: "saved" until you read past the end of it.
    return v !== null && v.startsWith("to:") && localPosition(id).index < Number(v.slice(3)) - 20;
  } catch {
    return false;
  }
}

export async function downloadArticle(
  a: Article,
  s: VoiceSettings,
  onProgress: (done: number, total: number) => void,
) {
  if (!("caches" in window)) throw new Error("This browser can't save articles offline.");
  const data = await caches.open(DATA);
  const audio = await caches.open(AUDIO);
  await data.add(`/api/articles/${a.id}`);

  // A book would mean thousands of paragraphs of voice: save the next stretch from where you are.
  const spoken = a.blocks.flatMap((b, i) => (b.type === "img" || !b.text ? [] : [i]));
  const from = Math.max(0, localPosition(a.id).index);
  const blocks = spoken.length > BOOK_BLOCKS ? spoken.filter((i) => i >= from).slice(0, BOOK_BLOCKS) : spoken;
  let done = 0;
  onProgress(done, blocks.length);

  const one = async (i: number) => {
    const path = ttsPath(a.id, i, s);
    const res = await fetch(path);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.url) throw new Error(json.error || "Couldn't make the audio.");
    await data.put(path, new Response(JSON.stringify(json), { headers: { "content-type": "application/json" } }));
    const url = new URL(json.url, location.href).toString();
    if (!(await audio.match(url))) {
      const file = await fetch(url, { mode: "cors" });
      if (!file.ok) throw new Error("Couldn't save the audio.");
      await audio.put(url, file);
    }
    onProgress(++done, blocks.length);
  };

  // Two at a time: quick, without flooding the voice service.
  const queue = [...blocks];
  await Promise.all(
    [0, 1].map(async () => {
      while (queue.length) await one(queue.shift()!);
    }),
  );
  try {
    localStorage.setItem(flag(a.id), blocks.length < spoken.length ? `to:${blocks[blocks.length - 1] ?? 0}` : "1");
  } catch {}
}
