"use client";

import { plainError } from "./plain";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Article, VoiceSettings } from "./types";
import { demoAudioUrl, demoSampleUrl } from "./demo";
import { SAMPLE_TEXT, partnerVoice } from "./voices";
import { wordAt, wordAtChar, wordTimeline } from "./words";
import { alignWords, speechSpan, wordAtTime } from "./align";
import { isDownloaded, ttsPath } from "./offline";

export type Status = "idle" | "loading" | "playing" | "paused" | "error";

const posKey = (id: string) => `reader:pos:${id}`;

/** Where you got to in an article on this device, and when. */
export function localPosition(id: string): { index: number; at: number } {
  try {
    const [i, t] = (localStorage.getItem(posKey(id)) ?? "").split("|");
    return i ? { index: Number(i), at: Number(t) || 0 } : { index: -1, at: 0 };
  } catch {
    return { index: -1, at: 0 };
  }
}

export const savedPosition = (id: string) => localPosition(id).index;

export function storePosition(id: string, index: number) {
  try {
    if (index < 0) localStorage.removeItem(posKey(id));
    else localStorage.setItem(posKey(id), `${index}|${Date.now()}`);
  } catch {}
}

const speedKey = (id: string) => `reader:speed:${id}`;

/** The speed reader's own place in an article: the word, and when it was left there. */
export function speedPosition(id: string): { word: number; at: number } {
  try {
    const [w, t] = (localStorage.getItem(speedKey(id)) ?? "").split("|");
    return w ? { word: Number(w), at: Number(t) || 0 } : { word: -1, at: 0 };
  } catch {
    return { word: -1, at: 0 };
  }
}

export function storeSpeedPosition(id: string, word: number) {
  try {
    localStorage.setItem(speedKey(id), `${word}|${Date.now()}`);
  } catch {}
}

export const spokenIndices = (a: Article | null) =>
  // Code and tables are for looking at: the voice goes past them.
  a ? a.blocks.flatMap((b, i) => (b.type === "img" || b.type === "pre" || b.type === "table" || !b.text ? [] : [i])) : [];

/** Reads text aloud with the browser's own voice. Used by the demo when no recording exists. */
function speak(text: string, rate: number, onEnd: () => void, onWord?: (word: number) => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  u.rate = rate;
  const voice = synth.getVoices().find((v) => v.lang === "en-GB") ?? synth.getVoices().find((v) => v.lang.startsWith("en"));
  if (voice) u.voice = voice;
  u.onend = onEnd;
  if (onWord) u.onboundary = (e) => e.name === "word" && onWord(wordAtChar(text, e.charIndex + 1));
  synth.speak(u);
  return true;
}

const stopSpeaking = () => {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
};

/** In demo mode, audio comes from pre-made recordings in /public/demo/audio and the browser's voice. */
export type SleepMode = { kind: "off" } | { kind: "time"; until: number; minutes: number } | { kind: "end" };

export type PlayerOptions = {
  demo?: boolean;
  /** Called when the paragraph being read changes. */
  onPosition?: (a: Article, index: number, progress: number) => void;
  /** Called when an article ends. Return the next article to play it straight on. */
  onFinish?: (a: Article) => Promise<{ article: Article; start: number } | null>;
};

export function usePlayer(settings: VoiceSettings, { demo = false, onPosition, onFinish }: PlayerOptions = {}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [article, setArticle] = useState<Article | null>(null);
  const [index, setIndex] = useState(-1);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  // The spoken word changes several times a second, so it lives outside React state:
  // only the paragraph being read subscribes to it, and the rest of the app stays still.
  const words = useRef(createWordStore()).current;
  const setWord = words.set;
  const durations = useRef(new Map<string, number>());
  const [sleep, setSleepState] = useState<SleepMode>({ kind: "off" });
  const sleepRef = useRef<SleepMode>(sleep);
  sleepRef.current = sleep;
  const callbacks = useRef({ onPosition, onFinish });
  callbacks.current = { onPosition, onFinish };
  const timeline = useRef<number[]>([]);
  const starts = useRef<number[] | null>(null);
  // Exact word timing from Speech-to-Text: off unless switched on, and remembered on this device.
  const [exact, setExactState] = useState(false);
  const exactOn = useRef(false);
  const exactRun = useRef(-1);
  useEffect(() => {
    try {
      const on = localStorage.getItem("reader:exact") === "1";
      exactOn.current = on;
      setExactState(on);
    } catch {}
  }, []);
  const applyExact = useCallback((a: Article, i: number, s: VoiceSettings, token: number) => {
    exactTimings(a.id, i, s).then((t) => {
      if (t && token === run.current) {
        exactRun.current = token;
        starts.current = t;
      }
    });
  }, []);
  const urls = useRef(new Map<string, Promise<string | null>>());
  const run = useRef(0);
  const previewing = useRef(false);
  const speaking = useRef(false);
  const stepRef = useRef<(dir: 1 | -1) => void>(() => {});
  const advancing = useRef(false); // the next paragraph is starting by itself, not from a tap
  const inTitle = useRef(false); // reading an article's title before its first paragraph (survives pause and resume)
  const alt = useRef(false); // this article is read in the other voice
  /** The settings to read with: every other article in the other voice, when that's switched on. */
  const voiced = (s: VoiceSettings, a?: Article | null): VoiceSettings =>
    alt.current && s.alternate !== false && s.provider !== "elevenlabs" && !(a && isDownloaded(a.id)) // saved offline in your voice
      ? { ...s, voice: partnerVoice(s.voice) }
      : s;
  const voicedRef = useRef(voiced);
  voicedRef.current = voiced;
  const current = useRef(""); // the audio address of the paragraph playing
  const nextReady = useRef(""); // "article|block" whose audio is loaded and waiting
  const orderCache = useRef<{ id: string; order: number[] }>({ id: "", order: [] });
  const state = useRef({ article, index, settings });
  state.current = { article, index, settings };
  // What's playing right now, set the moment it changes rather than on the next render.
  const now = useRef({ id: "", index: -1 });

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
      p = fetch(ttsPath(a.id, i, s), { signal: AbortSignal.timeout(50_000) }).then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok || !json.url) throw new Error(json.error || "Couldn’t load the audio.");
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
  const unlockRef = useRef(unlock);
  unlockRef.current = unlock;

  /** Plays block i. With fromEnd, starts that many seconds before the block's end. */
  const playAt = useCallback(
    async (a: Article, i: number, fromEnd?: number, title = false) => {
      const audio = audioRef.current;
      if (!audio) return;
      const order = spokenIndices(a);
      if (!order.length) return;
      if (!order.includes(i)) i = order.find((x) => x > i) ?? order[0];

      const token = ++run.current;
      // Moving on by itself from the paragraph before: keep showing it as playing unless the next is slow to come.
      const auto = advancing.current;
      advancing.current = false;
      previewing.current = false;
      speaking.current = false;
      stopSpeaking();
      setArticle(a);
      setIndex(i);
      setWord(-1);
      now.current = { id: a.id, index: i };
      timeline.current = wordTimeline(a.blocks[i].text);
      starts.current = null;
      setError("");
      if (auto) setTimeout(() => token === run.current && audio.paused && setStatus("loading"), 900);
      else setStatus("loading");
      // The place is kept once the voice is actually speaking, not when a Listen that then fails is tapped.
      const keep = () => {
        storePosition(a.id, i);
        callbacks.current.onPosition?.(a, i, (order.indexOf(i) + 1) / order.length);
      };

      const s = voicedRef.current(state.current.settings, a);
      inTitle.current = false;
      audio.loop = false;
      try {
        // A new article starts with its title, then a breath, then the first paragraph.
        if (title && fromEnd === undefined && !demo) {
          const tu = await urlFor(a, -1, s).catch(() => null);
          if (token !== run.current) return;
          if (tu) {
            inTitle.current = true;
            current.current = tu;
            audio.src = tu;
            audio.defaultPlaybackRate = s.speed;
            audio.playbackRate = s.speed;
            await audio.play();
            if (token !== run.current) return;
            setStatus("playing");
            keep();
            alignWords(tu, a.title); // finds where its speech ends, so the paragraph can follow promptly
            urlFor(a, i, s)
              .then((u) => {
                if (!u || token !== run.current) return;
                warm(u);
                nextReady.current = `${a.id}|${i}`;
                alignWords(u, a.blocks[i].text);
              })
              .catch(() => {});
            return;
          }
        }
        const url = await urlFor(a, i, s);
        if (token !== run.current) return;
        if (!url) {
          // Demo without a recording for this voice: the browser reads it instead.
          audio.pause();
          speaking.current = true;
          const ok = speak(
            a.blocks[i].text,
            s.speed,
            () => {
              if (token === run.current) stepRef.current(1);
            },
            (w) => token === run.current && setWord(w),
          );
          if (!ok) throw new Error("This browser can’t read aloud");
          setStatus("playing");
          keep();
          return;
        }
        current.current = url;
        // Skip the silence the voice leaves before it starts, keeping a breath of it.
        const span = auto && fromEnd === undefined ? speechSpan(url) : undefined;
        audio.src = span && span.start > 0.2 ? `${url}#t=${(span.start - 0.1).toFixed(2)}` : url;
        audio.defaultPlaybackRate = s.speed;
        audio.playbackRate = s.speed;
        if (fromEnd !== undefined) {
          await new Promise<void>((resolve) => {
            if (audio.readyState >= 1) return resolve();
            audio.addEventListener("loadedmetadata", () => resolve(), { once: true });
            audio.load();
          });
          if (token !== run.current) return;
          audio.currentTime = Math.max(0, audio.duration - fromEnd);
        }
        await audio.play();
        if (token !== run.current) return;
        setStatus("playing");
        keep();
        // Time the words once playback has started, so it doesn't hold up the first sound.
        // Exact times from Speech-to-Text win; the estimate from the audio's pauses covers until they arrive.
        // Exact timing costs money per minute, so it only runs when switched on (the sync button in the speed reader).
        if (!demo && (exactOn.current || s.provider === "elevenlabs")) applyExact(a, i, s, token);
        alignWords(url, a.blocks[i].text).then((t) => {
          if (token === run.current && exactRun.current !== token) starts.current = t;
        });
        // Generate the next two paragraphs while this one plays.
        const pos = order.indexOf(i);
        order
          .slice(pos + 1, pos + 3)
          .forEach((n) =>
            urlFor(a, n, s)
              .then((u) => {
                // Time the next paragraphs' words when the phone is idle, not at the paragraph change.
                if (u) idle(() => (!demo && (exactOn.current || s.provider === "elevenlabs") ? exactTimings(a.id, n, s) : alignWords(u, a.blocks[n].text)));
              })
              .catch(() => {}),
          );
      } catch (err) {
        if (token !== run.current) return;
        setStatus("error");
        setError(plainError(err instanceof Error ? err.message : undefined));
      }
    },
    [urlFor],
  );

  const playAtRef = useRef(playAt);
  playAtRef.current = playAt;

  const step = useCallback(
    (dir: 1 | -1) => {
      const { article: a, index: i } = state.current;
      if (!a) return;
      if (inTitle.current) {
        // Next during the title goes to the first paragraph; back starts the title again.
        inTitle.current = false;
        return playAt(a, i, undefined, dir === -1);
      }
      const order = spokenIndices(a);
      const pos = order.indexOf(i);
      const next = order[pos + dir];
      if (next === undefined) {
        if (dir === 1) {
          const audio = audioRef.current;
          advancing.current = false;
          setStatus("idle");
          setIndex(-1);
          storePosition(a.id, -1);
          const stopHere = sleepRef.current.kind === "end";
          if (stopHere) setSleepState({ kind: "off" });
          const going = Boolean(state.current.settings.autoplay) && !stopHere;
          // With the screen locked, iPhone stops a page that goes quiet; a little silence keeps it
          // going while the next article is found and its title made.
          if (audio && going) {
            audio.src = "/silence.mp3";
            audio.loop = true;
            audio.play().catch(() => {});
          } else audio?.pause();
          const token = run.current;
          callbacks.current.onFinish?.(a).then((nextUp) => {
            if (!nextUp || stopHere || token !== run.current) {
              if (audio && token === run.current) {
                audio.loop = false;
                audio.pause();
              }
              return;
            }
            // The next article in the other voice, if that's on, and from its title when starting fresh.
            alt.current = !alt.current;
            playAtRef.current(nextUp.article, nextUp.start, undefined, nextUp.start === spokenIndices(nextUp.article)[0]);
          });
        }
        return;
      }
      playAt(a, next);
    },
    [playAt],
  );
  stepRef.current = step;

  /** On to what comes next: the first paragraph after a title, or the next paragraph. */
  const advanceRef = useRef(() => {});
  advanceRef.current = () => {
    const { article: a, index: i } = state.current;
    advancing.current = true;
    if (a && inTitle.current) {
      inTitle.current = false;
      playAtRef.current(a, i);
    } else stepRef.current(1);
  };

  /** Skip back by time, crossing into earlier paragraphs when needed. */
  const back = useCallback(
    (seconds = 30) => {
      const audio = audioRef.current;
      const { article: a, index: i } = state.current;
      if (!audio || !a || i < 0) return;
      unlockRef.current();
      const speed = state.current.settings.speed;
      if (!speaking.current && audio.currentTime >= seconds * speed) {
        audio.currentTime -= seconds * speed;
        if (audio.paused) audio.play().then(() => setStatus("playing")).catch(() => {});
        return;
      }
      // Seconds of listening map to more audio time at higher speeds.
      let remaining = seconds * speed - (speaking.current ? 0 : audio.currentTime);
      const order = spokenIndices(a);
      let pos = order.indexOf(i) - 1;
      if (pos < 0) return void playAt(a, order[0]);
      while (pos > 0) {
        const d = durations.current.get(`${a.id}|${order[pos]}`);
        if (d === undefined || remaining <= d) break;
        remaining -= d;
        pos--;
      }
      playAt(a, order[pos], remaining);
    },
    [playAt],
  );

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
      if (a.audio || a.video) return; // these play in their own player, not the voice
      unlock();
      const sameArticle = state.current.article?.id === a.id;
      if (!sameArticle) alt.current = false;
      const first = spokenIndices(a)[0];
      if (from !== undefined) return playAt(a, from, undefined, from === first && !sameArticle);
      if (sameArticle && state.current.index >= 0) return resume();
      const saved = savedPosition(a.id);
      return playAt(a, saved >= 0 ? saved : first ?? 0, undefined, saved < 0);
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
      advanceRef.current();
    };
    audio.addEventListener("ended", onEnded);
    return () => audio.removeEventListener("ended", onEnded);
  }, [step]);

  // Remember each paragraph's length, for skipping back across paragraphs.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onMeta = () => {
      const { article: a, index: i } = state.current;
      if (a && i >= 0 && !previewing.current && Number.isFinite(audio.duration)) {
        durations.current.set(`${a.id}|${i}`, audio.duration);
      }
    };
    audio.addEventListener("loadedmetadata", onMeta);
    return () => audio.removeEventListener("loadedmetadata", onMeta);
  }, []);

  // The next paragraph's audio, fetched into the browser ahead of time.
  const warmAudio = useRef<HTMLAudioElement | null>(null);
  /** Load a paragraph's audio into the browser ahead of time, reusing one element for it. */
  const warm = (url: string) => {
    const el = (warmAudio.current ??= Object.assign(new Audio(), { preload: "auto" }));
    if (el.src !== url) {
      el.src = url;
      el.load();
    }
  };
  const warmNext = () => {
    const { article: a, index: i } = state.current;
    const s = voicedRef.current(state.current.settings, a);
    if (!a) return;
    const order = spokenIndices(a);
    const n = order[order.indexOf(i) + 1];
    if (n === undefined) return;
    urlFor(a, n, s)
      .then((u) => {
        if (!u) return;
        warm(u);
        nextReady.current = `${a.id}|${n}`;
        // ElevenLabs sends exact word times with its audio, so they cost nothing.
        if (exactOn.current || s.provider === "elevenlabs") exactTimings(a.id, n, s);
        alignWords(u, a.blocks[n].text); // also finds where the speech starts and stops
      })
      .catch(() => {});
  };

  /** How far through the article the voice is right now, 0 to 1, read straight from the audio. */
  const progressNow = useCallback((): number => {
    const a = state.current.article;
    const audio = audioRef.current;
    if (!a) return 0;
    if (orderCache.current.id !== a.id) orderCache.current = { id: a.id, order: spokenIndices(a) };
    const order = orderCache.current.order;
    const pos = Math.max(0, order.indexOf(now.current.index));
    const within = audio && audio.duration > 0 && !previewing.current && !inTitle.current ? Math.min(1, audio.currentTime / audio.duration) : 0;
    return order.length ? (pos + within) / order.length : 0;
  }, []);

  // Follow the spoken word while audio plays.
  useEffect(() => {
    if (status !== "playing") return;
    let frame = 0;
    let last = -2;
    let warmed = false;
    let advanced = false;
    let segment = current.current;
    const tick = () => {
      const audio = audioRef.current;
      // With a few seconds of this paragraph left, load the next one's audio so it starts without a gap.
      // A new piece of audio (the first paragraph after the title, say) starts the checks afresh.
      if (current.current !== segment) {
        segment = current.current;
        warmed = advanced = false;
      }
      if (!warmed && !inTitle.current && audio && !demo && audio.duration > 0 && audio.duration - audio.currentTime < 5 * audio.playbackRate) {
        warmed = true;
        warmNext();
      }
      // Once the voice has stopped speaking, move on after a short pause rather than playing out the
      // silence at the end of the file, as long as the next paragraph is ready to go.
      if (!advanced && audio && !speaking.current && !previewing.current && audio.duration > 0) {
        const { article: a, index: i } = state.current;
        const span = speechSpan(current.current);
        if (a && span && audio.currentTime >= span.end + 0.35 * audio.playbackRate && audio.currentTime < audio.duration - 0.05) {
          const order = spokenIndices(a);
          const n = inTitle.current ? i : order[order.indexOf(i) + 1];
          if (n !== undefined && nextReady.current === `${a.id}|${n}`) {
            advanced = true;
            advanceRef.current();
          }
        }
      }
      const reading = !inTitle.current; // not the title
      if (reading && audio && !speaking.current && !previewing.current && audio.duration > 0) {
        // A few hundredths ahead, so the mark lands as the word is heard rather than after.
        const t = audio.currentTime + 0.04 * audio.playbackRate;
        const w = starts.current ? wordAtTime(starts.current, t) : wordAt(timeline.current, t / audio.duration);
        if (w !== last) {
          last = w;
          setWord(w);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, index]);

  // Sleep timer: fade out and pause when the time is up.
  useEffect(() => {
    if (sleep.kind !== "time") return;
    const id = setInterval(() => {
      const left = sleep.until - Date.now();
      const audio = audioRef.current;
      if (audio && left < 8000 && left > 0) audio.volume = Math.max(0, left / 8000);
      if (left <= 0) {
        clearInterval(id);
        run.current++;
        stopSpeaking();
        audio?.pause();
        if (audio) audio.volume = 1;
        setStatus((s) => (s === "playing" || s === "loading" ? "paused" : s));
        setSleepState({ kind: "off" });
      }
    }, 500);
    return () => clearInterval(id);
  }, [sleep]);

  const setSleep = useCallback((minutes: number | "end" | "off") => {
    if (audioRef.current) audioRef.current.volume = 1;
    if (minutes === "off") setSleepState({ kind: "off" });
    else if (minutes === "end") setSleepState({ kind: "end" });
    else setSleepState({ kind: "time", until: Date.now() + minutes * 60_000, minutes });
  }, []);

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
    try {
      ms.setActionHandler("seekforward", null); // an episode's handler, if one was playing
    } catch {}
    try {
      ms.setActionHandler("seekbackward", () => back(30));
    } catch {}
    return () => {
      (["play", "pause", "nexttrack", "previoustrack", "seekbackward"] as const).forEach((a) =>
        ms.setActionHandler(a, null),
      );
    };
  }, [article, resume, pause, step, back, status === "playing"]);

  // An episode or video stops when the voice starts.
  useEffect(() => {
    if (status === "playing") window.dispatchEvent(new Event("reader:voice-play"));
  }, [status]);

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
    const token = ++run.current;
    previewing.current = true;
    speaking.current = false;
    stopSpeaking();
    setStatus((st) => (st === "playing" || st === "loading" ? "paused" : st));
    if (demo) {
      const url = await demoSampleUrl(s);
      if (token !== run.current) return;
      if (!url) {
        audio.pause();
        if (!speak(SAMPLE_TEXT, s.speed, () => {})) throw new Error("This browser can’t read aloud");
        return;
      }
      audio.src = url;
      audio.playbackRate = s.speed;
      await audio.play();
      return;
    }
    const q = new URLSearchParams({ sample: "1", provider: s.provider, voice: s.voice });
    if (s.provider === "gemini") q.set("style", s.style);
    const res = await fetch(`/api/tts?${q}`, { signal: AbortSignal.timeout(50_000) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.url) throw new Error(json.error || "Couldn’t load the sample");
    // A later tap on another voice wins.
    if (token !== run.current) return;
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

  /** The word being spoken this instant, read straight from the audio, for views that redraw every frame. */
  const wordNow = useCallback((): { id: string; index: number; word: number } | null => {
    const audio = audioRef.current;
    const { id, index: i } = now.current;
    if (!id || i < 0) return null;
    if (speaking.current) return { id, index: i, word: words.get() };
    if (!audio || previewing.current || !(audio.duration > 0)) return null;
    if (inTitle.current) return { id, index: i, word: -1 };
    const t = audio.currentTime + 0.04 * audio.playbackRate;
    const w = starts.current ? wordAtTime(starts.current, t) : wordAt(timeline.current, t / audio.duration);
    return { id, index: i, word: w };
  }, []);

  /** Get a paragraph's audio ready before Listen is tapped. */
  const prefetch = useCallback(
    (a: Article, i: number) => {
      if (demo) return;
      const order = spokenIndices(a);
      const n = order.includes(i) ? i : order.find((x) => x > i);
      if (n === undefined) return;
      // The other voice only for the article that's playing in it.
      const s = a.id === state.current.article?.id ? voicedRef.current(state.current.settings, a) : state.current.settings;
      urlFor(a, n, s)
        .then((u) => (u ? (exactOn.current || s.provider === "elevenlabs" ? exactTimings(a.id, n, s) : alignWords(u, a.blocks[n].text)) : null))
        .catch(() => {});
    },
    [urlFor, demo],
  );

  const setExact = useCallback(
    (on: boolean) => {
      exactOn.current = on;
      setExactState(on);
      try {
        localStorage.setItem("reader:exact", on ? "1" : "0");
      } catch {}
      // Time the paragraph that's playing now, rather than waiting for the next one.
      const a = state.current.article;
      if (on && !demo && a && now.current.id === a.id) applyExact(a, now.current.index, voicedRef.current(state.current.settings, a), run.current);
    },
    [applyExact, demo],
  );

  const next = useCallback(() => step(1), [step]);
  const prev = useCallback(() => step(-1), [step]);

  // One object that only changes when something in it does, so views given the player can skip redraws.
  return useMemo(
    () => ({
      article,
      index,
      words,
      wordNow,
      progressNow,
      prefetch,
      sleep,
      setSleep,
      status,
      error,
      progress,
      position,
      listen,
      toggle,
      pause,
      next,
      prev,
      back,
      preview,
      setArticle,
      exact,
      setExact,
      unlock,
    }),
    [article, index, words, wordNow, progressNow, prefetch, sleep, setSleep, status, error, progress, position, listen, toggle, pause, next, prev, back, preview, exact, setExact, unlock],
  );
}

export type Player = ReturnType<typeof usePlayer>;

const timingCache = new Map<string, Promise<number[] | null>>();

/** Word start times from the server's Speech-to-Text pass, once per paragraph and voice. */
function exactTimings(id: string, block: number, s: VoiceSettings): Promise<number[] | null> {
  const url = ttsPath(id, block, s).replace("/api/tts", "/api/timings");
  let p = timingCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { starts?: number[] } | null) => j?.starts ?? null)
      .catch(() => null);
    p.then((t) => !t && timingCache.delete(url)); // try again next time if it failed
    timingCache.set(url, p);
  }
  return p;
}

function idle(fn: () => void) {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void };
  if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 3000 });
  else setTimeout(fn, 400);
}

export type WordStore = ReturnType<typeof createWordStore>;

function createWordStore() {
  let value = -1;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (w: number) => {
      if (w === value) return;
      value = w;
      listeners.forEach((l) => l());
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

/** The word being spoken, for the one component that shows it. */
export function useSpokenWord(store: WordStore) {
  return useSyncExternalStore(store.subscribe, store.get, () => -1);
}
