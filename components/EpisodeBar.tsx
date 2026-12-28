"use client";

import { AnimatePresence, motion } from "motion/react";
import { CircleNotch, Pause, Play } from "@phosphor-icons/react";
import { episode, useEpisode } from "@/lib/episode";

/**
 * The episode that's playing, from anywhere in the app: its artwork and title, and play or pause. Tapping the title opens its article, if it's in the queue.
 */
export default function EpisodeBar({
  hidden,
  openId,
  onOpen,
  raised = false,
}: {
  raised?: boolean; // over an open article: above its reading bar rather than the tabs
  hidden: boolean;
  openId: string | null;
  onOpen: (articleId: string) => void;
}) {
  const ep = useEpisode();
  const info = ep.info;
  // Not over its own article, which has the full player.
  const show = Boolean(info) && !hidden && !(openId && openId === info?.articleId);
  return (
    <div className={`chrome pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3 ${raised ? "bottom-[calc(max(env(safe-area-inset-bottom),8px)+132px)]" : "bottom-[calc(max(env(safe-area-inset-bottom),8px)+62px)]"}`}>
      <AnimatePresence>
        {show && info ? (
          <motion.div
            key="episode-bar"
            initial={{ y: 24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
            transition={{ type: "spring", bounce: 0.18, duration: 0.35 }}
            className="pointer-events-auto flex max-w-[360px] items-center gap-3 rounded-full bg-pill p-1.5 text-pill-ink shadow-float"
          >
            <button
              onClick={() => info.articleId && onOpen(info.articleId)}
              className="flex min-w-0 items-center gap-2.5 rounded-full text-left"
              aria-label={info.articleId ? `Open ${info.title}` : info.title}
            >
              {info.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={info.image} alt="" className="size-10 shrink-0 rounded-full object-cover" />
              ) : (
                <span className="size-10 shrink-0 rounded-full bg-pill-ink/15" />
              )}
              <span className="min-w-0">
                <span className="block max-w-[190px] truncate text-[13px] font-medium leading-tight">{info.title}</span>
                <span className="block max-w-[190px] truncate text-[12px] leading-tight text-pill-ink-2">{ep.failed ? "Couldn’t load the audio" : info.show}</span>
              </span>
            </button>
            <button
              onClick={() => episode.toggle(info)}
              aria-label={ep.playing ? "Pause" : "Play"}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-pill-ink text-pill active:scale-95"
            >
              {ep.waiting && ep.playing ? (
                <CircleNotch size={16} className="animate-spin" />
              ) : ep.playing ? (
                <Pause size={14} weight="fill" />
              ) : (
                <Play size={14} weight="fill" className="translate-x-[1px]" />
              )}
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
