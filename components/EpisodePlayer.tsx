"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowClockwise, ArrowCounterClockwise, CircleNotch, Pause, Play } from "@phosphor-icons/react";

const SPEEDS = [1, 1.2, 1.5, 1.75, 2];

const clock = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60).toString().padStart(2, "0");
  return h ? `${h}:${m.toString().padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

/**
 * A podcast episode in its article: artwork, a scrubber, back 15 and forward 30, speed.
 * It remembers where you stopped on this device, stops the voice when it starts, and stops when
 * the voice starts.
 */
export default function EpisodePlayer({
  id,
  src,
  image,
  title,
  show,
  duration,
  voicePlaying,
  onPlay,
  inArticle = true,
}: {
  id: string;
  src: string;
  image?: string;
  title: string;
  show: string;
  duration?: number;
  voicePlaying: boolean;
  onPlay: () => void;
  inArticle?: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(duration ?? 0);
  const [speed, setSpeed] = useState(1);
  const key = `reader:episode:${src}`; // by its audio, so a place found in a feed carries into the queue
  const lastSaved = useRef(-1);
  const save = (t: number) => {
    lastSaved.current = t;
    try {
      localStorage.setItem(key, String(t));
    } catch {}
  };

  // Pick up where you left off.
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(key)) || 0;
    } catch {}
    setTime(saved);
    const start = () => saved && (a.currentTime = saved);
    a.addEventListener("loadedmetadata", start, { once: true });
    try {
      setSpeed(Number(localStorage.getItem("reader:episode-speed")) || 1);
    } catch {}
    return () => a.removeEventListener("loadedmetadata", start);
  }, [key]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed]);

  // The voice and an episode don't play over each other.
  useEffect(() => {
    if (voicePlaying) audio.current?.pause();
  }, [voicePlaying]);
  useEffect(() => {
    const stop = () => audio.current?.pause();
    window.addEventListener("reader:voice-play", stop);
    return () => window.removeEventListener("reader:voice-play", stop);
  }, []);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      onPlay();
      if (a.preload !== "auto") a.preload = "auto";
      a.play().catch(() => {});
    } else a.pause();
  };
  const skip = (by: number) => {
    const a = audio.current;
    if (a) a.currentTime = Math.max(0, Math.min((a.duration || length) - 1, a.currentTime + by));
  };
  const seekTo = (clientX: number) => {
    const a = audio.current;
    const el = bar.current;
    if (!a || !el || !length) return;
    const r = el.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * length;
    a.currentTime = at;
    setTime(at);
  };

  // The lock screen and headphone buttons.
  useEffect(() => {
    if (!playing || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: show, artwork: image ? [{ src: image, sizes: "512x512" }] : [] });
    navigator.mediaSession.setActionHandler("play", () => {
      onPlay(); // stops the voice
      audio.current?.play();
    });
    navigator.mediaSession.setActionHandler("pause", () => audio.current?.pause());
    navigator.mediaSession.setActionHandler("seekbackward", () => skip(-15));
    navigator.mediaSession.setActionHandler("seekforward", () => skip(30));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, title, show, image]);

  const done = length ? time / length : 0;
  return (
    <motion.div layoutId={inArticle ? `image-${id}` : undefined} className={`rounded-2xl bg-sunk p-4 ${inArticle ? "mt-8" : ""}`}>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLength(e.currentTarget.duration)}
        onTimeUpdate={(e) => {
          // Redrawn once a second rather than at every update, and the place saved every ten.
          const t = Math.floor(e.currentTarget.currentTime);
          setTime((prev) => (Math.floor(prev) === t ? prev : t));
          if (t % 10 === 0 && t !== lastSaved.current) save(t);
        }}
        onPause={(e) => {
          setPlaying(false);
          save(Math.floor(e.currentTarget.currentTime));
        }}
        onEnded={() => {
          try {
            localStorage.removeItem(key);
          } catch {}
        }}
      />
      <div className="flex items-center gap-4">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="size-[72px] shrink-0 rounded-xl object-cover" />
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-ink-3">{show}</p>
          <p className="mt-0.5 text-[13px] tabular-nums text-ink-3">
            {time > 0 ? `${clock(time)} of ${clock(length)}` : length ? clock(length) : "Episode"}
          </p>
        </div>
      </div>

      <div
        ref={bar}
        role="slider"
        aria-label="Position"
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(time)}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seekTo(e.clientX);
        }}
        onPointerMove={(e) => e.buttons && seekTo(e.clientX)}
        onKeyDown={(e) => (e.key === "ArrowLeft" ? skip(-15) : e.key === "ArrowRight" ? skip(30) : undefined)}
        className="relative mt-5 flex h-6 cursor-pointer touch-none items-center"
      >
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-ink/10">
          <div className="h-full rounded-full bg-ink" style={{ width: `${done * 100}%` }} />
        </div>
        <div className="absolute size-3 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${done * 100}%` }} />
      </div>
      <div className="flex justify-between text-[11.5px] tabular-nums text-ink-3">
        <span>{clock(time)}</span>
        <span>-{clock(Math.max(0, length - time))}</span>
      </div>

      <div className="mt-2 grid grid-cols-5 items-center">
        <button
          onClick={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
            setSpeed(next);
            try {
              localStorage.setItem("reader:episode-speed", String(next));
            } catch {}
          }}
          aria-label="Speed"
          className="justify-self-start rounded-full px-2 py-2 text-[13px] font-medium tabular-nums text-ink-2 hover:text-ink"
        >
          {speed}×
        </button>
        <button onClick={() => skip(-15)} aria-label="Back 15 seconds" className="grid size-10 place-items-center justify-self-center text-ink-2 hover:text-ink active:scale-95">
          <Skip back />
        </button>
        <button
          onClick={toggle}
          aria-label={playing ? "Pause" : "Play"}
          className="grid size-12 place-items-center justify-self-center rounded-full bg-ink text-bg active:scale-95"
        >
          {waiting && playing ? (
            <CircleNotch size={20} className="animate-spin" />
          ) : playing ? (
            <Pause size={20} weight="fill" />
          ) : (
            <Play size={20} weight="fill" className="ml-0.5" />
          )}
        </button>
        <button onClick={() => skip(30)} aria-label="Forward 30 seconds" className="grid size-10 place-items-center justify-self-center text-ink-2 hover:text-ink active:scale-95">
          <Skip />
        </button>
        <span />
      </div>
    </motion.div>
  );
}

function Skip({ back = false }: { back?: boolean }) {
  const Icon = back ? ArrowCounterClockwise : ArrowClockwise;
  return (
    <span className="relative grid size-[20px] place-items-center">
      <Icon size={23} className="absolute -inset-[1.5px]" />
      <span className="relative mt-[1px] text-[7px] font-semibold tabular-nums leading-none">{back ? 15 : 30}</span>
    </span>
  );
}
