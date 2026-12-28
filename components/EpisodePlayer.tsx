"use client";

import Img from "./Img";
import { useEffect, useRef, useState } from "react";
import { episode, savedPlace, useEpisode } from "@/lib/episode";
import { motion } from "motion/react";
import { ArrowClockwise, ArrowCounterClockwise, CircleNotch, Pause, Play } from "@phosphor-icons/react";


const clock = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60).toString().padStart(2, "0");
  return h ? `${h}:${m.toString().padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

/**
 * A podcast episode: its square artwork, a scrubber, back 15 and forward 30, speed. It plays through
 * the app's one episode player (lib/episode.ts), so it carries on when you leave, and the bar at the
 * bottom of the screen controls it from anywhere.
 */
export default function EpisodePlayer({
  id,
  src,
  image,
  title,
  show,
  duration,
  articleId,
  start,
  inArticle = true,
  chapters,
  chapter,
  label,
  art,
}: {
  id: string;
  src: string;
  image?: string;
  title: string;
  show: string;
  duration?: number;
  articleId?: string;
  start?: number;
  voicePlaying?: boolean;
  onPlay?: () => void;
  inArticle?: boolean;
  chapters?: { src: string; title: string; duration?: number }[]; // a recorded book: plays on to the next chapter
  chapter?: number;
  label?: string; // shown under the artwork in place of the show's name
  art?: React.ReactNode; // shown in place of the image (a book's cover); null for none
}) {
  const ep = useEpisode();
  const mine = ep.info?.src === src;
  const info = { src, title, show, image, duration, articleId, start, chapters, chapter, book: chapters ? show : undefined };
  const [placeHere, setPlaceHere] = useState(0);
  useEffect(() => setPlaceHere(savedPlace(src) || start || 0), [src, start]);
  const time = mine ? ep.time : placeHere;
  const length = (mine && ep.duration) || duration || 0;
  const playing = mine && ep.playing;
  const bar = useRef<HTMLDivElement>(null);

  const seekTo = (clientX: number) => {
    const el = bar.current;
    if (!el || !length) return;
    const r = el.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * length;
    if (mine) episode.seek(at);
    else {
      try {
        localStorage.setItem(`reader:episode:${src}`, String(Math.floor(at)));
      } catch {}
      setPlaceHere(at);
    }
  };
  const skip = (by: number) => (mine ? episode.skip(by) : setPlaceHere((t) => Math.max(0, t + by)));

  const done = length ? Math.min(1, time / length) : 0;
  return (
    <div className={`${art === null ? "relative px-1" : "rounded-2xl bg-ink/[0.035] p-3"} ${inArticle ? "mt-8" : ""}`}>
      {/* The show's artwork, whole and square, with the same margin on every side. Only the artwork grows
          from the queue's thumbnail; the controls round it just appear. */}
      {art === null ? null : art ? (
        <motion.div layoutId={inArticle ? `image-${id}` : undefined} className="mx-auto mt-3 w-[52%]">
          {art}
        </motion.div>
      ) : image ? (
        <motion.div
          layoutId={inArticle ? `image-${id}` : undefined}
          className={chapters ? "mx-auto mt-3 aspect-[2/3] w-[52%] overflow-hidden rounded-[3px] bg-sunk" : "aspect-square w-full overflow-hidden rounded-xl bg-sunk"}
        >
          <Img layout src={image} alt="" loading="eager" className="size-full object-cover" />
        </motion.div>
      ) : null}
      <p className={`truncate text-center text-[13px] text-ink-3 ${art || (image && art !== null) ? "mt-4" : ""}`}>{mine && ep.failed ? "Couldn’t load the audio" : (label ?? show)}</p>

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
        className="relative mx-1 mt-3 flex h-6 cursor-pointer touch-none items-center"
      >
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-ink/10">
          <div className="h-full rounded-full bg-ink" style={{ width: `${done * 100}%` }} />
        </div>
        <div className="absolute size-3 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${done * 100}%` }} />
      </div>
      <div className="mx-1 flex justify-between text-[11.5px] tabular-nums text-ink-3">
        <span>{clock(time)}</span>
        <span>-{clock(Math.max(0, length - time))}</span>
      </div>

      <div className="mt-2 grid grid-cols-5 items-center px-1">
        <button
          onClick={() => episode.cycleRate()}
          aria-label="Speed"
          className="justify-self-start rounded-full px-2 py-2 text-[13px] font-medium tabular-nums text-ink-2 hover:text-ink"
        >
          {ep.rate}×
        </button>
        <button onClick={() => skip(-15)} aria-label="Back 15 seconds" className="grid size-10 place-items-center justify-self-center text-ink-2 hover:text-ink active:scale-95">
          <Skip back />
        </button>
        <button
          onClick={() => episode.toggle(info)}
          aria-label={playing ? "Pause" : "Play"}
          className={`grid place-items-center justify-self-center rounded-full bg-ink text-bg active:scale-95 ${art === null ? "size-14" : "size-12"}`}
        >
          {mine && ep.waiting && playing ? (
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
    </div>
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
