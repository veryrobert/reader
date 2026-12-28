"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowCounterClockwise, Check, CircleNotch, Moon, Pause, Play, SkipForward } from "@phosphor-icons/react";
import type { VoiceSettings } from "@/lib/types";
import type { Player as PlayerState } from "@/lib/usePlayer";
import { SPEEDS } from "@/lib/voices";

type Props = {
  player: PlayerState;
  settings: VoiceSettings;
  onSpeed: (speed: number) => void;
  raised?: boolean; // over an open article: above its reading bar rather than the tabs
  hidden?: boolean; // an episode or a video started after it, and has the bottom of the screen
};

export default function Player({
  player,
  settings,
  onSpeed,
  hidden = false,
  raised = false,
}: Props) {
  const { status } = player;
  const active = player.article && status !== "idle" ? player.article : null;

  // In a reader that isn't the one playing, offer to listen to it instead.
  // Starting is done from the toolbar; the bar shows whatever is playing.
  const showBar = Boolean(active) && !hidden;
  const visible = showBar;
  const busy = status === "loading";
  const playing = status === "playing";

  const [sleepMenu, setSleepMenu] = useState(false);
  useEffect(() => {
    if (!showBar) setSleepMenu(false);
  }, [showBar]);
  useEffect(() => {
    if (!sleepMenu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSleepMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sleepMenu]);
  const sleepOn = player.sleep.kind !== "off";

  const cycleSpeed = () => {
    const i = SPEEDS.indexOf(settings.speed);
    onSpeed(SPEEDS[(i + 1) % SPEEDS.length] ?? 1);
  };

  return (
    <div className={`chrome pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3 ${raised ? "bottom-[calc(max(env(safe-area-inset-bottom),8px)+132px)]" : "bottom-[calc(max(env(safe-area-inset-bottom),8px)+62px)]"}`}>
      <AnimatePresence mode="popLayout">
        {visible ? (
          <motion.div
            key="bar"
            initial={{ y: 24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
            transition={{ type: "spring", bounce: 0.18, duration: 0.35 }}
            className="pointer-events-auto relative overflow-hidden rounded-full bg-pill text-pill-ink shadow-float"
          >
            {active ? (
              <div className="grid grid-cols-[1fr_auto_1fr] items-center p-1">
                <div className="flex items-center justify-end gap-0.5">
                  <button
                    onClick={cycleSpeed}
                    aria-label="Playback speed"
                    className="size-10 rounded-full text-[12px] font-medium tabular-nums text-pill-ink-2 transition-colors hover:text-pill-ink"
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
                  className="mx-1 grid size-10 place-items-center rounded-full bg-pill-ink text-pill transition-transform duration-150 active:scale-95"
                >
                  <motion.span
                    key={busy ? "busy" : playing ? "pause" : "play"}
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.18 }}
                    className="grid place-items-center"
                  >
                    {busy ? (
                      <CircleNotch size={16} className="animate-spin" />
                    ) : playing ? (
                      <Pause size={14} weight="fill" />
                    ) : (
                      <Play size={14} weight="fill" className="translate-x-[1px]" />
                    )}
                  </motion.span>
                </button>
                <div className="flex items-center justify-start gap-0.5">
                  <IconButton label="Next paragraph" onClick={player.next}>
                    <SkipForward size={18} weight="fill" />
                  </IconButton>
                  <IconButton label="Sleep timer" onClick={() => setSleepMenu((v) => !v)} on={sleepOn}>
                    <Moon size={18} weight={sleepOn ? "fill" : "regular"} />
                  </IconButton>
                </div>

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
              className="pointer-events-auto absolute bottom-[56px] w-[220px] origin-bottom overflow-hidden rounded-2xl bg-pill p-1.5 text-pill-ink shadow-float"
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
                    {on ? <Check size={16} /> : null}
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
            className="pointer-events-none absolute bottom-[68px] line-clamp-4 max-w-[340px] break-words rounded-2xl bg-surface px-4 py-3 text-[13px] leading-snug text-ink-2 shadow-float ring-1 ring-line"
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
      className={`grid size-10 place-items-center rounded-full transition-colors hover:text-pill-ink active:scale-95 ${
        on ? "text-pill-ink" : "text-pill-ink-2"
      }`}
    >
      {children}
    </button>
  );
}

function Back30() {
  return (
    <span className="relative grid size-[20px] place-items-center">
      <ArrowCounterClockwise size={23} className="absolute -inset-[1.5px]" />
      <span className="relative mt-[1px] text-[7px] font-semibold tabular-nums leading-none">30</span>
    </span>
  );
}

/** A hairline across the very top of the screen showing how far through the article the voice is. */
export function TopProgress({ player, hidden = false }: { player: PlayerState; hidden?: boolean }) {
  const bar = useRef<HTMLDivElement>(null);
  const active = Boolean(player.article) && !hidden;
  const progressNow = player.progressNow;
  const running = player.status === "playing";
  useEffect(() => {
    if (!active) return;
    const draw = () => bar.current && (bar.current.style.transform = `scaleX(${progressNow()})`);
    // Drawn every frame only while playing; once otherwise, so a paused page can sit idle.
    if (!running) return void requestAnimationFrame(draw);
    let frame = 0;
    const tick = () => {
      draw();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, running, progressNow, player.index]);
  return (
    <AnimatePresence>
      {active ? (
        <motion.div
          key="top-progress"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="pointer-events-none fixed inset-x-0 top-0 z-[41] h-[2px]"
          aria-hidden
        >
          <div ref={bar} className="h-full w-full origin-left bg-ink/55" style={{ transform: "scaleX(0)" }} />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
