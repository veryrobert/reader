"use client";

import { useSyncExternalStore } from "react";

// Podcast episodes play through one audio element that lives for as long as the app is open, so an
// episode keeps going when you leave its article or close the sheet it started in. Components read it
// through useEpisode(); the bar at the bottom of the screen (EpisodeBar) controls it from anywhere.

export type EpisodeInfo = {
  src: string;
  title: string;
  show: string;
  image?: string;
  articleId?: string; // the article it's in, if it was saved; tapping the bar opens it
  duration?: number;
  start?: number; // where another device left it, used when this one has no place of its own
  chapters?: { src: string; title: string; duration?: number }[]; // a recorded book: plays on to the next
  chapter?: number; // which of `chapters` this is
  book?: string; // the book's title, for a chapter
};

/** Seconds to skip at the start of each LibriVox chapter ("This is a LibriVox recording…"), 0 for none. */
export const INTRO_SKIPS = [0, 10, 15, 20];
export function introSkip(): number {
  try {
    return Number(localStorage.getItem("reader:intro-skip")) || 0;
  } catch {
    return 0;
  }
}

/** The chapter of a recorded book to carry on from, kept on this device. */
const bookKey = (articleId: string) => `reader:book:${articleId}`;
export function savedChapter(articleId: string, synced?: { chapter?: number; updatedAt?: string }): number | null {
  try {
    const v = localStorage.getItem(bookKey(articleId));
    const at = Number(localStorage.getItem(`${bookKey(articleId)}:at`)) || 0;
    // Another device got further more recently: its chapter wins.
    if (synced?.chapter !== undefined && (v === null || Date.parse(synced.updatedAt ?? "") > at)) return synced.chapter;
    return v === null ? (synced?.chapter ?? null) : Number(v) || 0;
  } catch {
    return synced?.chapter ?? null;
  }
}

/** The info for one chapter of a recorded book. */
export function chapterInfo(info: EpisodeInfo, n: number): EpisodeInfo | null {
  const c = info.chapters?.[n];
  return c ? { ...info, src: c.src, title: c.title, duration: c.duration, chapter: n, start: 0 } : null;
}

export type EpisodeState = {
  info: EpisodeInfo | null;
  playing: boolean;
  waiting: boolean;
  time: number;
  duration: number;
  rate: number;
  failed: boolean; // the audio couldn't be loaded
  sleep: Sleep;
};

/** A sleep timer: off, a time to stop at, or the end of the chapter. */
export type Sleep = { kind: "off" } | { kind: "time"; until: number; minutes: number } | { kind: "end" };
let sleepTimer: ReturnType<typeof setTimeout> | undefined;

const SPEEDS = [1, 1.2, 1.5, 1.75, 2];
const key = (src: string) => `reader:episode:${src}`; // the place in each episode, kept on this device

let audio: HTMLAudioElement | null = null;
let state: EpisodeState = { info: null, playing: false, waiting: false, time: 0, duration: 0, rate: 1, failed: false, sleep: { kind: "off" } };
const listeners = new Set<() => void>();
let lastSaved = -1;

function set(patch: Partial<EpisodeState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function savedPlace(src: string): number {
  try {
    return Number(localStorage.getItem(key(src))) || 0;
  } catch {
    return 0;
  }
}

function remember(t: number) {
  if (!state.info) return;
  lastSaved = Math.floor(t);
  try {
    localStorage.setItem(key(state.info.src), String(lastSaved));
  } catch {}
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  const a = new Audio();
  a.preload = "auto";
  a.addEventListener("play", () => set({ playing: true }));
  a.addEventListener("pause", () => {
    set({ playing: false });
    remember(a.currentTime);
  });
  a.addEventListener("waiting", () => set({ waiting: true }));
  a.addEventListener("error", () => a.getAttribute("src") && set({ playing: false, waiting: false, failed: true }));
  a.addEventListener("playing", () => set({ waiting: false, failed: false }));
  a.addEventListener("loadedmetadata", () => Number.isFinite(a.duration) && set({ duration: a.duration }));
  a.addEventListener("timeupdate", () => {
    const t = Math.floor(a.currentTime);
    if (t !== Math.floor(state.time)) set({ time: t });
    if (t > 0 && t % 10 === 0 && t !== lastSaved) remember(t); // not at 0: a seek that hasn't landed yet
  });
  a.addEventListener("ended", () => {
    const info = state.info;
    if (info)
      try {
        localStorage.removeItem(key(info.src));
      } catch {}
    // A chapter of a book: go straight on to the next one, unless the sleep timer says stop here.
    const next = info && info.chapter !== undefined ? chapterInfo(info, info.chapter + 1) : null;
    if (next && state.sleep.kind === "end") {
      set({ sleep: { kind: "off" }, info: null });
      episode.play(next);
      audio?.pause();
      return;
    }
    if (next) {
      set({ info: null }); // so the finished chapter's place isn't saved again as it changes
      window.dispatchEvent(new CustomEvent("reader:episode-chapter", { detail: { articleId: info?.articleId, chapter: next.chapter } }));
      episode.play(next);
      return;
    }
    // Finished: forget the place (clearing info first, so closing doesn't save the end again), and for a
    // book its chapter too, so it starts from the beginning next time. The app marks its article done.
    if (info?.articleId && info.chapter !== undefined)
      try {
        localStorage.removeItem(bookKey(info.articleId));
        localStorage.removeItem(`${bookKey(info.articleId)}:at`);
      } catch {}
    set({ info: null, playing: false, time: 0 });
    window.dispatchEvent(new CustomEvent("reader:episode-ended", { detail: info?.articleId }));
    episode.close();
  });
  try {
    a.playbackRate = Number(localStorage.getItem("reader:episode-speed")) || 1;
  } catch {}
  set({ rate: a.playbackRate });
  // The voice and an episode don't play over each other.
  window.addEventListener("reader:voice-play", () => a.pause());
  window.addEventListener("reader:media-play", (e) => (e as CustomEvent).detail === "video" && a.pause());
  audio = a;
  return a;
}

function session(info: EpisodeInfo) {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  ms.metadata = new MediaMetadata({ title: info.title, artist: info.show, album: info.book, artwork: info.image ? [{ src: info.image, sizes: "512x512" }] : [] });
  ms.setActionHandler("play", () => episode.play(info));
  ms.setActionHandler("pause", () => episode.pause());
  try {
    ms.setActionHandler("seekbackward", () => episode.skip(-15));
    ms.setActionHandler("seekforward", () => episode.skip(30));
  } catch {}
}

export const episode = {
  /** Play an episode, from where you left it; carries on if it's the one already loaded. */
  play(info: EpisodeInfo) {
    const a = element();
    window.dispatchEvent(new CustomEvent("reader:media-play", { detail: "episode" })); // stops the voice
    if (state.info?.src !== info.src) {
      if (state.info) remember(a.currentTime);
      const from = savedPlace(info.src) || info.start || (info.chapters ? introSkip() : 0);
      set({ info, time: from, duration: info.duration ?? 0, waiting: true, failed: false });
      a.src = info.src;
      if (from) a.addEventListener("loadedmetadata", () => (a.currentTime = from), { once: true });
    } else if (!state.info?.articleId && info.articleId) set({ info });
    a.playbackRate = state.rate;
    a.play().catch(() => set({ waiting: false }));
    session(info);
    if (info.articleId && info.chapter !== undefined)
      try {
        localStorage.setItem(bookKey(info.articleId), String(info.chapter));
        localStorage.setItem(`${bookKey(info.articleId)}:at`, String(Date.now()));
      } catch {}
  },
  /** Call during a tap: lets a later play() start on phones that need a gesture (iPhone). */
  unlock() {
    const a = element();
    if (state.info) return;
    a.src = "/silence.mp3";
    a.play()
      .then(() => a.pause())
      .catch(() => {});
  },
  pause() {
    audio?.pause();
  },
  toggle(info: EpisodeInfo) {
    if (state.info?.src === info.src && state.playing) episode.pause();
    else episode.play(info);
  },
  skip(by: number) {
    const a = audio;
    if (!a || !state.info) return;
    a.currentTime = Math.max(0, Math.min((a.duration || state.duration) - 1, a.currentTime + by));
    set({ time: a.currentTime });
  },
  seek(t: number) {
    if (!audio || !state.info) return;
    audio.currentTime = t;
    set({ time: t });
  },
  cycleRate() {
    const next = SPEEDS[(SPEEDS.indexOf(state.rate) + 1) % SPEEDS.length] ?? 1;
    if (audio) audio.playbackRate = next;
    try {
      localStorage.setItem("reader:episode-speed", String(next));
    } catch {}
    set({ rate: next });
  },
  /** Stop after some minutes, at the end of the chapter, or never. */
  setSleep(v: number | "end" | "off") {
    clearTimeout(sleepTimer);
    if (v === "off") return set({ sleep: { kind: "off" } });
    if (v === "end") return set({ sleep: { kind: "end" } });
    set({ sleep: { kind: "time", until: Date.now() + v * 60_000, minutes: v } });
    sleepTimer = setTimeout(() => {
      audio?.pause();
      set({ sleep: { kind: "off" } });
    }, v * 60_000);
  },
  /** Stop and put it away. */
  close() {
    if (audio) {
      remember(audio.currentTime);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    set({ info: null, playing: false, waiting: false, time: 0, duration: 0 });
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const server: EpisodeState = { info: null, playing: false, waiting: false, time: 0, duration: 0, rate: 1, failed: false, sleep: { kind: "off" } };

/** The episode's state without re-rendering, for code that only needs to react to changes. */
export function watchEpisode(l: (s: EpisodeState) => void): () => void {
  const run = () => l(state);
  listeners.add(run);
  return () => listeners.delete(run);
}

export function useEpisode(): EpisodeState {
  return useSyncExternalStore(subscribe, () => state, () => server);
}
