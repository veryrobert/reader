"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { Loader2, Play } from "lucide-react";
import type { Provider, VoiceSettings } from "@/lib/types";
import { DEFAULT_STYLE, PROVIDERS, VOICES } from "@/lib/voices";
import { isRecorded } from "@/lib/demo";
import type { SleepMode } from "@/lib/usePlayer";

type Props = {
  open: boolean;
  settings: VoiceSettings;
  onChange: (s: Partial<VoiceSettings>) => void;
  onClose: () => void;
  onPreview: (s: VoiceSettings) => Promise<void>;
  sleep: SleepMode;
  onSleep: (m: number | "end" | "off") => void;
  demo?: boolean;
};

const SLEEP_OPTIONS: { label: string; value: number | "end" | "off" }[] = [
  { label: "Off", value: "off" },
  { label: "15m", value: 15 },
  { label: "30m", value: 30 },
  { label: "60m", value: 60 },
  { label: "End", value: "end" },
];

export default function VoiceSheet({ open, settings, onChange, onClose, onPreview, sleep, onSleep, demo = false }: Props) {
  const drag = useDragControls();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!open || sleep.kind !== "time") return;
    const id = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, [open, sleep]);
  const sleepValue = sleep.kind === "time" ? sleep.minutes : sleep.kind;
  const minutesLeft = sleep.kind === "time" ? Math.max(1, Math.ceil((sleep.until - Date.now()) / 60_000)) : 0;
  const [style, setStyle] = useState(settings.style);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setStyle(settings.style), [settings.style]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const preview = async () => {
    setPreviewing(true);
    setError("");
    try {
      await onPreview({ ...settings, style });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't play the sample");
    } finally {
      setPreviewing(false);
    }
  };

  const close = () => {
    if (style !== settings.style) onChange({ style });
    onClose();
  };

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="scrim"
            onClick={close}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
          />
          <motion.div
            key="sheet"
            role="dialog"
            aria-label="Listening"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%", transition: { type: "spring", bounce: 0, duration: 0.35 } }}
            transition={{ type: "spring", bounce: 0.08, duration: 0.55 }}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => (info.offset.y > 120 || info.velocity.y > 600) && close()}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-[28px] bg-surface pb-[max(env(safe-area-inset-bottom),20px)] shadow-float no-scrollbar sm:bottom-4 sm:rounded-[28px]"
          >
            <div
              onPointerDown={(e) => drag.start(e)}
              className="sticky top-0 z-10 touch-none bg-surface/90 px-6 pb-3 pt-3 backdrop-blur-xl"
            >
              <div className="mx-auto h-1 w-9 rounded-full bg-ink/15" />
              <div className="mt-4 flex items-center justify-between">
                <h2 className="title-serif text-[26px] leading-none">Listening</h2>
                <button onClick={close} className="rounded-full px-3 py-1.5 text-[14px] text-ink-2 hover:text-ink">
                  Done
                </button>
              </div>

            </div>

            <div className="px-6">
              <section className="mt-2">
                <div className="flex items-baseline justify-between px-1">
                  <p className="text-[13px] text-ink-3">Sleep timer</p>
                  <p className="text-[12.5px] tabular-nums text-ink-3">
                    {sleep.kind === "time" ? `${minutesLeft} min left` : sleep.kind === "end" ? "Stops after this article" : ""}
                  </p>
                </div>
                <div className="mt-2 grid grid-cols-5 rounded-full bg-sunk p-1">
                  {SLEEP_OPTIONS.map((o) => {
                    const on = sleepValue === o.value;
                    return (
                      <button
                        key={o.label}
                        onClick={() => onSleep(o.value)}
                        className={`relative z-10 h-9 rounded-full text-[14px] transition-colors duration-200 ${
                          on ? "text-ink" : "text-ink-3 hover:text-ink-2"
                        }`}
                      >
                        {on ? (
                          <motion.span
                            layoutId="sleep-pill"
                            className="absolute inset-0 -z-10 rounded-full bg-[var(--seg)] shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                            transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
                          />
                        ) : null}
                        {o.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 flex items-center justify-between gap-4 px-1">
                  <p className="text-[15px]">Play the next article</p>
                  <button
                    role="switch"
                    aria-checked={settings.autoplay}
                    aria-label="Play the next article"
                    onClick={() => onChange({ autoplay: !settings.autoplay })}
                    className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200 ${
                      settings.autoplay ? "bg-pill" : "bg-ink/15"
                    }`}
                  >
                    <motion.span
                      animate={{ x: settings.autoplay ? 20 : 0 }}
                      transition={{ type: "spring", bounce: 0.2, duration: 0.35 }}
                      className={`absolute left-[3px] top-[3px] size-6 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.2)] ${
                        settings.autoplay ? "bg-pill-ink" : "bg-surface"
                      }`}
                    />
                  </button>
                </div>
              </section>

              <div className="my-6 h-px bg-line" />

              <p className="px-1 text-[13px] text-ink-3">Voice</p>
              <div className="relative mt-2 grid grid-cols-2 rounded-full bg-sunk p-1">
                {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => onChange({ provider: p })}
                    className={`relative z-10 h-9 rounded-full text-[14px] transition-colors duration-200 ${
                      settings.provider === p ? "text-ink" : "text-ink-3 hover:text-ink-2"
                    }`}
                  >
                    {settings.provider === p ? (
                      <motion.span
                        layoutId="provider-pill"
                        className="absolute inset-0 -z-10 rounded-full bg-[var(--seg)] shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                        transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
                      />
                    ) : null}
                    {PROVIDERS[p].label}
                  </button>
                ))}
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={settings.provider}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="mt-3 px-1 text-[13px] leading-snug text-ink-3"
                >
                  {PROVIDERS[settings.provider].note}
                  {demo ? (
                    <span className="mt-1 block text-ink-2">
                      {isRecorded({ ...settings, style })
                        ? `${settings.voice} is recorded for the demo.`
                        : `${settings.voice} isn't recorded for the demo, so your browser's voice reads instead. Charon and Kore on Chirp, and Kore on Gemini, are recorded.`}
                    </span>
                  ) : null}
                </motion.p>
              </AnimatePresence>
            
              <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {VOICES.map((v) => {
                  const on = settings.voice === v.name;
                  return (
                    <button
                      key={v.name}
                      onClick={() => onChange({ voice: v.name })}
                      className={`relative flex h-11 items-center justify-between rounded-xl px-3.5 text-left text-[14px] transition-colors duration-200 ${
                        on ? "text-pill-ink" : "text-ink hover:bg-mark"
                      }`}
                    >
                      {on ? (
                        <motion.span
                          layoutId="voice-pill"
                          className="absolute inset-0 rounded-xl bg-pill"
                          transition={{ type: "spring", bounce: 0.15, duration: 0.4 }}
                        />
                      ) : null}
                      <span className="relative">{v.name}</span>
                      <span className={`relative text-[11px] ${on ? "text-pill-ink-2" : "text-ink-3"}`}>
                        {v.tone === "f" ? "F" : "M"}
                      </span>
                    </button>
                  );
                })}
              </div>

              <AnimatePresence initial={false}>
                {settings.provider === "gemini" ? (
                  <motion.div
                    key="style"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pt-6">
                      <div className="flex items-baseline justify-between">
                        <label htmlFor="style" className="text-[13px] font-medium">
                          Direction
                        </label>
                        {style !== DEFAULT_STYLE ? (
                          <button
                            onClick={() => setStyle(DEFAULT_STYLE)}
                            className="text-[12px] text-ink-3 hover:text-ink-2"
                          >
                            Reset
                          </button>
                        ) : null}
                      </div>
                      <textarea
                        id="style"
                        value={style}
                        onChange={(e) => setStyle(e.target.value)}
                        onBlur={() => style !== settings.style && onChange({ style })}
                        rows={3}
                        className="mt-2 w-full resize-none rounded-2xl bg-sunk px-4 py-3 text-[16px] leading-relaxed sm:text-[14px] outline-none ring-line focus:ring-1"
                      />
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <button
                onClick={preview}
                disabled={previewing}
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-pill text-[15px] font-medium text-pill-ink transition-transform active:scale-[0.98]"
              >
                {previewing ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Play size={14} fill="currentColor" strokeWidth={0} />
                )}
                Hear {settings.voice}
              </button>
              {error ? <p className="mt-3 text-center text-[13px] text-ink-2">{error}</p> : null}
            </div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
