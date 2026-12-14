"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2, Moon, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { Article, VoiceSettings } from "@/lib/types";
import type { Player as PlayerState } from "@/lib/usePlayer";
import { SPEEDS } from "@/lib/voices";

type Props = {
  player: PlayerState;
  settings: VoiceSettings;
  candidate: Article | null;
  startFor: (a: Article) => number;
  onSpeed: (speed: number) => void;
};

export default function Player({
  player,
  settings,
  candidate,
  startFor,
  onSpeed,
}: Props) {
  const { status } = player;
  const active = player.article && status !== "idle" ? player.article : null;

  // In a reader that isn't the one playing, offer to listen to it instead.
  const showListen = Boolean(candidate && (!active || active.id !== candidate.id));
  const showBar = Boolean(active) && !showListen;
  const visible = showListen || showBar;
  const busy = status === "loading";
  const playing = status === "playing";

  const [sleepMenu, setSleepMenu] = useState(false);
  useEffect(() => {
    if (!showBar) setSleepMenu(false);
  }, [showBar]);
  const sleepOn = player.sleep.kind !== "off";

  const cycleSpeed = () => {
    const i = SPEEDS.indexOf(settings.speed);
    onSpeed(SPEEDS[(i + 1) % SPEEDS.length] ?? 1);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(env(safe-area-inset-bottom),14px)]">
      <AnimatePresence mode="popLayout">
        {visible ? (
          <motion.div
            key={showListen ? "listen" : "bar"}
            layout
            initial={{ y: 24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
            transition={{ type: "spring", bounce: 0.18, duration: 0.55 }}
            className="pointer-events-auto relative overflow-hidden rounded-full bg-pill text-pill-ink shadow-float"
          >
            {showListen && candidate ? (
              <div className="flex items-center p-1.5">
                <button
                  onClick={() => player.listen(candidate, startFor(candidate))}
                  className="flex h-12 items-center gap-2.5 rounded-full pl-4 pr-5 text-[15px] font-medium transition-transform active:scale-[0.97]"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-pill-ink text-pill">
                    <Play size={14} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
                  </span>
                  Listen
                  <span className="font-normal text-pill-ink-2">{candidate.minutes} min</span>
                </button>
              </div>
            ) : active ? (
              <div className="grid grid-cols-[1fr_auto_1fr] items-center p-1.5">
                <div className="flex items-center justify-end gap-0.5">
                  <button
                    onClick={cycleSpeed}
                    aria-label="Playback speed"
                    className="size-11 rounded-full text-[13px] font-medium tabular-nums text-pill-ink-2 transition-colors hover:text-pill-ink"
                  >
                    {settings.speed}×
                  </button>
                  <IconButton label="Back 30 seconds" onClick={() => player.back(30)}>
                    <Back30 />
                  </IconButton>
                </div>
                <button
                  onClick={player.toggle}
                  aria-label={playing || busy ? "Pause" : "Play"}
                  className="mx-1.5 grid size-12 place-items-center rounded-full bg-pill-ink text-pill transition-transform duration-150 active:scale-95"
                >
                  <motion.span
                    key={busy ? "busy" : playing ? "pause" : "play"}
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.18 }}
                    className="grid place-items-center"
                  >
                    {busy ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : playing ? (
                      <Pause size={17} fill="currentColor" strokeWidth={0} />
                    ) : (
                      <Play size={17} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
                    )}
                  </motion.span>
                </button>
                <div className="flex items-center justify-start gap-0.5">
                  <IconButton label="Next paragraph" onClick={player.next}>
                    <SkipForward size={17} fill="currentColor" strokeWidth={1.6} />
                  </IconButton>
                  <IconButton label="Sleep timer" onClick={() => setSleepMenu((v) => !v)} on={sleepOn}>
                    <Moon size={17} strokeWidth={1.6} fill={sleepOn ? "currentColor" : "none"} />
                  </IconButton>
                </div>

                <motion.span
                  className="absolute bottom-0 left-0 h-[2px] bg-pill-ink/50"
                  animate={{ width: `${player.progress * 100}%` }}
                  transition={{ type: "spring", bounce: 0, duration: 0.8 }}
                />
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {showBar && sleepMenu ? (
          <>
            <div key="sleep-scrim" className="pointer-events-auto fixed inset-0" onClick={() => setSleepMenu(false)} />
            <motion.div
              key="sleep-menu"
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97, transition: { duration: 0.15 } }}
              transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
              className="pointer-events-auto absolute bottom-[calc(max(env(safe-area-inset-bottom),14px)+74px)] w-[220px] origin-bottom overflow-hidden rounded-2xl bg-pill p-1.5 text-pill-ink shadow-float"
            >
              <p className="px-3 pb-1 pt-2 text-[12px] text-pill-ink-2">
                {player.sleep.kind === "time"
                  ? `Sleep in ${Math.max(1, Math.ceil((player.sleep.until - Date.now()) / 60_000))} min`
                  : player.sleep.kind === "end"
                    ? "Stops after this article"
                    : "Sleep timer"}
              </p>
              {SLEEP.map((o) => {
                const on =
                  player.sleep.kind === "time" ? player.sleep.minutes === o.value : player.sleep.kind === o.value;
                return (
                  <button
                    key={o.label}
                    onClick={() => {
                      player.setSleep(o.value);
                      setSleepMenu(false);
                    }}
                    className="flex h-10 w-full items-center justify-between rounded-xl px-3 text-left text-[14px] transition-colors hover:bg-pill-ink/10"
                  >
                    {o.label}
                    {on ? <Check size={15} strokeWidth={2} /> : null}
                  </button>
                );
              })}
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {showBar && status === "error" ? (
          <motion.p
            key="error"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute bottom-[calc(max(env(safe-area-inset-bottom),14px)+76px)] line-clamp-4 max-w-[340px] break-words rounded-2xl bg-surface px-4 py-3 text-[13px] leading-snug text-ink-2 shadow-float ring-1 ring-line"
          >
            {player.error}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const SLEEP: { label: string; value: number | "end" | "off" }[] = [
  { label: "Off", value: "off" },
  { label: "15 minutes", value: 15 },
  { label: "30 minutes", value: 30 },
  { label: "60 minutes", value: 60 },
  { label: "End of article", value: "end" },
];

function IconButton({
  label,
  onClick,
  on = false,
  children,
}: {
  label: string;
  onClick: () => void;
  on?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className={`grid size-11 place-items-center rounded-full transition-colors hover:text-pill-ink active:scale-95 ${
        on ? "text-pill-ink" : "text-pill-ink-2"
      }`}
    >
      {children}
    </button>
  );
}

function Back30() {
  return (
    <span className="relative grid size-[22px] place-items-center">
      <RotateCcw size={22} strokeWidth={1.5} className="absolute inset-0" />
      <span className="relative mt-[1px] text-[8px] font-semibold tabular-nums leading-none">30</span>
    </span>
  );
}
