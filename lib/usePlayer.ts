"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Article, VoiceSettings } from "./types";
import { demoAudioUrl, demoSampleUrl } from "./demo";
import { SAMPLE_TEXT } from "./voices";

export type Status = "idle" | "loading" | "playing" | "paused" | "error";

const posKey = (id: string) => `reader:pos:${id}`;

export function savedPosition(id: string): number {
  try {
    const v = localStorage.getItem(posKey(id));
    return v ? Number(v) : -1;
  } catch {
    return -1;
  }
}

function storePosition(id: string, index: number) {
  try {
    if (index < 0) localStorage.removeItem(posKey(id));
    else localStorage.setItem(posKey(id), String(index));
  } catch {}
}

export const spokenIndices = (a: Article | null) =>
  a ? a.blocks.flatMap((b, i) => (b.type === "img" || !b.text ? [] : [i])) : [];

/** Reads text aloud with the browser's own voice. Used by the demo when no recording exists. */
function speak(text: string, rate: number, onEnd: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  u.rate = rate;
  const voice = synth.getVoices().find((v) => v.lang === "en-GB") ?? synth.getVoices().find((v) => v.lang.startsWith("en"));
  if (voice) u.voice = voice;
  u.onend = onEnd;
  synth.speak(u);
  return true;
}

const stopSpeaking = () => {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
};

/** In demo mode, audio comes from pre-made recordings in /public/demo/audio and the browser's voice. */
export function usePlayer(settings: VoiceSettings, demo = false) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [article, setArticle] = useState<Article | null>(null);
  const [index, setIndex] = useState(-1);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const urls = useRef(new Map<string, Promise<string | null>>());
  const run = useRef(0);
  const previewing = useRef(false);
  const speaking = useRef(false);
  const stepRef = useRef<(dir: 1 | -1) => void>(() => {});
  const state = useRef({ article, index, settings });
  state.current = { article, index, settings };

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audioRef.current = audio;
    return () => {
      audio.pause();
      audioRef.current = null;
    };
  }, []);

  const keyFor = (a: Article, i: number, s: VoiceSettings) =>
    [a.id, i, s.provider, s.voice, s.provider === "gemini" ? s.style : ""].join("|");

  const urlFor = useCallback((a: Article, i: number, s: VoiceSettings) => {
    const key = keyFor(a, i, s);
    let p = urls.current.get(key);
    if (!p && demo) {
      p = demoAudioUrl(a.id, i, s);
      urls.current.set(key, p);
    }
    if (!p) {
      const q = new URLSearchParams({
        id: a.id,
        block: String(i),
        provider: s.provider,
        voice: s.voice,
      });
      if (s.provider === "gemini") q.set("style", s.style);
      p = fetch(`/api/tts?${q}`).then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok || !json.url) throw new Error(json.error || "Couldn't load audio");
        return json.url as string;
      });
      p.catch(() => urls.current.delete(key));
      urls.current.set(key, p);
    }
    return p;
  }, [demo]);

  /** Must be called inside a tap so iOS lets later audio play. */
  const unlock = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.paused || audio.src) return;
    audio.src = "/silence.mp3";
    audio.play().catch(() => {});
  }, []);

  const playAt = useCallback(
    async (a: Article, i: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const order = spokenIndices(a);
      if (!order.length) return;
      if (!order.includes(i)) i = order.find((x) => x > i) ?? order[0];

      const token = ++run.current;
      previewing.current = false;
      speaking.current = false;
      stopSpeaking();
      setArticle(a);
      setIndex(i);
      setError("");
      setStatus("loading");
      storePosition(a.id, i);

      const s = state.current.settings;
      try {
        const url = await urlFor(a, i, s);
        if (token !== run.current) return;
        if (!url) {
          // Demo without a recording for this voice: the browser reads it instead.
          audio.pause();
          speaking.current = true;
          const ok = speak(a.blocks[i].text, s.speed, () => {
            if (token === run.current) stepRef.current(1);
          });
          if (!ok) throw new Error("This browser can't read aloud");
          setStatus("playing");
          return;
        }
        audio.src = url;
        audio.defaultPlaybackRate = s.speed;
        audio.playbackRate = s.speed;
        await audio.play();
        if (token !== run.current) return;
        setStatus("playing");
        // Generate the next two paragraphs while this one plays.
        const pos = order.indexOf(i);
        order.slice(pos + 1, pos + 3).forEach((n) => urlFor(a, n, s).catch(() => {}));
      } catch (err) {
        if (token !== run.current) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : "Playback failed");
      }
    },
    [urlFor],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      const { article: a, index: i } = state.current;
      if (!a) return;
      const order = spokenIndices(a);
      const pos = order.indexOf(i);
      const next = order[pos + dir];
      if (next === undefined) {
        if (dir === 1) {
          audioRef.current?.pause();
          setStatus("idle");
          setIndex(-1);
          storePosition(a.id, -1);
        }
        return;
      }
      playAt(a, next);
    },
    [playAt],
  );
  stepRef.current = step;

  const pause = useCallback(() => {
    run.current++;
    stopSpeaking();
    audioRef.current?.pause();
    setStatus((s) => (s === "idle" ? s : "paused"));
  }, []);

  const resume = useCallback(() => {
    const audio = audioRef.current;
    const { article: a, index: i } = state.current;
    if (!audio || !a) return;
    if (!speaking.current && !previewing.current && audio.src && !audio.src.endsWith("/silence.mp3") && audio.currentTime > 0 && !audio.ended && i >= 0) {
      audio.play().then(() => setStatus("playing")).catch(() => playAt(a, i));
    } else {
      playAt(a, Math.max(0, i));
    }
  }, [playAt]);

  /** Start or continue an article from a tap. */
  const listen = useCallback(
    (a: Article, from?: number) => {
      unlock();
      const sameArticle = state.current.article?.id === a.id;
      if (from !== undefined) return playAt(a, from);
      if (sameArticle && state.current.index >= 0) return resume();
      const saved = savedPosition(a.id);
      return playAt(a, saved >= 0 ? saved : 0);
    },
    [playAt, resume, unlock],
  );

  const toggle = useCallback(() => {
    if (status === "playing" || status === "loading") pause();
    else if (state.current.article) {
      unlock();
      resume();
    }
  }, [status, pause, resume, unlock]);

  // Advance when a paragraph ends.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => {
      if (audio.src.endsWith("/silence.mp3") || previewing.current) return;
      step(1);
    };
    audio.addEventListener("ended", onEnded);
    return () => audio.removeEventListener("ended", onEnded);
  }, [step]);

  // Speed changes apply straight away.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = settings.speed;
    audio.playbackRate = settings.speed;
  }, [settings.speed]);

  // Voice changes restart the current paragraph in the new voice.
  const voiceKey = `${settings.provider}|${settings.voice}|${settings.provider === "gemini" ? settings.style : ""}`;
  const lastVoice = useRef(voiceKey);
  useEffect(() => {
    if (lastVoice.current === voiceKey) return;
    lastVoice.current = voiceKey;
    const { article: a, index: i } = state.current;
    if (a && i >= 0 && (status === "playing" || status === "loading")) playAt(a, i);
  }, [voiceKey, status, playAt]);

  // Lock screen and headphone controls.
  useEffect(() => {
    if (!("mediaSession" in navigator) || !article) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: article.title,
      artist: article.author || article.site,
      album: "Reader",
      artwork: article.image
        ? [{ src: article.image, sizes: "512x512" }]
        : [{ src: "/icon", sizes: "512x512", type: "image/png" }],
    });
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => resume());
    ms.setActionHandler("pause", () => pause());
    ms.setActionHandler("nexttrack", () => step(1));
    ms.setActionHandler("previoustrack", () => step(-1));
    return () => {
      (["play", "pause", "nexttrack", "previoustrack"] as const).forEach((a) =>
        ms.setActionHandler(a, null),
      );
    };
  }, [article, resume, pause, step]);

  useEffect(() => {
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState =
        status === "playing" ? "playing" : status === "paused" ? "paused" : "none";
    }
  }, [status]);

  const preview = useCallback(async (s: VoiceSettings) => {
    const audio = audioRef.current;
    if (!audio) return;
    unlock();
    run.current++;
    previewing.current = true;
    speaking.current = false;
    stopSpeaking();
    setStatus((st) => (st === "playing" || st === "loading" ? "paused" : st));
    if (demo) {
      const url = await demoSampleUrl(s);
      if (!url) {
        audio.pause();
        if (!speak(SAMPLE_TEXT, s.speed, () => {})) throw new Error("This browser can't read aloud");
        return;
      }
      audio.src = url;
      audio.playbackRate = s.speed;
      await audio.play();
      return;
    }
    const q = new URLSearchParams({ sample: "1", provider: s.provider, voice: s.voice });
    if (s.provider === "gemini") q.set("style", s.style);
    const res = await fetch(`/api/tts?${q}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.url) throw new Error(json.error || "Couldn't load the sample");
    audio.src = json.url;
    audio.playbackRate = s.speed;
    await audio.play();
  }, [unlock, demo]);

  const progress = useMemo(() => {
    const order = spokenIndices(article);
    if (!order.length || index < 0) return 0;
    return (order.indexOf(index) + 1) / order.length;
  }, [article, index]);

  const position = useMemo(() => {
    const order = spokenIndices(article);
    return { current: Math.max(0, order.indexOf(index)) + 1, total: order.length };
  }, [article, index]);

  return {
    article,
    index,
    status,
    error,
    progress,
    position,
    listen,
    toggle,
    pause,
    next: () => step(1),
    prev: () => step(-1),
    preview,
    setArticle,
  };
}

export type Player = ReturnType<typeof usePlayer>;
