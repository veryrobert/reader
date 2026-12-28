"use client";

import { motion } from "motion/react";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CircleNotch,
  Gauge,
  ListBullets,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "@phosphor-icons/react";

/** What's playing, when the bar is the player. */
export type NowPlaying = {
  playing: boolean;
  busy: boolean;
  progress: number; // 0 to 1
  times?: [string, string]; // elapsed and remaining, for a recording
  skips: "seconds" | "paragraphs"; // a recording skips by 15 and 30 seconds; the voice by paragraph
  onToggle: () => void;
  onBack: () => void;
  onForward: () => void;
};

/**
 * The one bar along the bottom of an article or a book: where you are, then Contents, Listen and Speed
 * read with Listen in the middle. Once listening it becomes the player: back, pause, forward.
 */
export default function ReadingBar({
  label,
  left,
  progress,
  hidden,
  onContents,
  onListen,
  onSpeedRead,
  now,
}: {
  label: string;
  left: string;
  progress: number; // 0 to 1
  hidden: boolean;
  onContents: (() => void) | null; // null: nothing to list
  onListen: (() => void) | null; // null: nothing to read aloud
  onSpeedRead: () => void;
  now: NowPlaying | null;
}) {
  const shown = now ? now.progress : progress;
  return (
    <nav
      aria-label={now ? "Player" : "Reading"}
      className={`chrome fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[max(env(safe-area-inset-bottom),8px)] transition-transform duration-200 ${
        hidden ? "pointer-events-none translate-y-full" : ""
      }`}
    >
      <div className="mx-auto max-w-[520px] px-5 pt-3">
        <div className="flex justify-between text-[12px] tabular-nums text-ink-2">
          <span className="min-w-0 truncate">{label}</span>
          <span className="shrink-0 pl-3">{now?.times ? "" : left}</span>
        </div>
        <div className="mt-2 h-[2px] overflow-hidden rounded-full bg-ink/10" aria-hidden>
          <div
            className="h-full origin-left bg-ink/55 transition-transform duration-200"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, shown))})` }}
          />
        </div>
        {now?.times ? (
          <div className="mt-1.5 flex justify-between text-[12px] tabular-nums text-ink-3">
            <span>{now.times[0]}</span>
            <span>{now.times[1]}</span>
          </div>
        ) : null}
        <div className={`grid grid-cols-[1fr_auto_1fr] ${now ? "h-[68px] items-center" : "h-[84px] items-end pb-1"}`}>
          {now ? (
            <>
              <Side label={now.skips === "seconds" ? "Back 15 seconds" : "Previous paragraph"} onClick={now.onBack}>
                {now.skips === "seconds" ? <Seconds n={15} back /> : <SkipBack size={20} weight="fill" />}
              </Side>
              <Centre label={now.playing || now.busy ? "Pause" : "Play"} onClick={now.onToggle}>
                <motion.span
                  key={now.busy ? "busy" : now.playing ? "pause" : "play"}
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.15 }}
                  className="grid place-items-center"
                >
                  {now.busy ? (
                    <CircleNotch size={20} className="animate-spin" />
                  ) : now.playing ? (
                    <Pause size={20} weight="fill" />
                  ) : (
                    <Play size={20} weight="fill" className="translate-x-px" />
                  )}
                </motion.span>
              </Centre>
              <Side label={now.skips === "seconds" ? "Forward 30 seconds" : "Next paragraph"} onClick={now.onForward}>
                {now.skips === "seconds" ? <Seconds n={30} /> : <SkipForward size={20} weight="fill" />}
              </Side>
            </>
          ) : (
            <>
              <Side label="Contents" onClick={onContents} caption>
                <ListBullets size={20} />
              </Side>
              <Centre label="Listen" onClick={onListen} caption>
                <Play size={20} weight="fill" className="translate-x-px" /* the triangle looks left of centre */ />
              </Centre>
              <Side label="Speed read" onClick={onSpeedRead} caption>
                <Gauge size={20} className="-translate-y-px" /* heavy at the bottom: up to look centred */ />
              </Side>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

function Side({
  label,
  onClick,
  caption = false,
  children,
}: {
  label: string;
  onClick: (() => void) | null;
  caption?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick ?? undefined}
      disabled={!onClick}
      aria-label={label}
      title={label}
      className="flex flex-col items-center gap-1 justify-self-center text-ink-2 transition-colors hover:text-ink disabled:opacity-40"
    >
      <span className="grid size-11 place-items-center rounded-full ring-1 ring-line">{children}</span>
      {caption ? <span className="text-[12px] text-ink-3" aria-hidden>{label}</span> : null}
    </button>
  );
}

function Centre({
  label,
  onClick,
  caption = false,
  children,
}: {
  label: string;
  onClick: (() => void) | null;
  caption?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick ?? undefined}
      disabled={!onClick}
      aria-label={label}
      title={label}
      className="mx-6 flex flex-col items-center gap-1 disabled:opacity-40"
    >
      <span className="grid size-14 place-items-center rounded-full bg-pill text-pill-ink transition-transform duration-150 active:scale-95">
        {children}
      </span>
      {caption ? <span className="text-[12px] text-ink-3" aria-hidden>{label}</span> : null}
    </button>
  );
}

/** A circular arrow with the seconds it skips inside. */
function Seconds({ n, back = false }: { n: number; back?: boolean }) {
  const Arrow = back ? ArrowCounterClockwise : ArrowClockwise;
  return (
    <span className="relative grid size-[22px] place-items-center">
      <Arrow size={24} className="absolute -inset-px" />
      <span className="relative mt-px text-[8px] font-medium tabular-nums leading-none">{n}</span>
    </span>
  );
}
