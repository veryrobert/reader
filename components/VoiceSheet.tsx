"use client";

import { plainError } from "@/lib/plain";
import { useEffect, useRef, useState } from "react";
import { useFocusTrap } from "@/lib/useFocusTrap";
import { lockScroll } from "./Sheet";
import { INTRO_SKIPS, introSkip } from "@/lib/episode";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { CaretRight, CircleNotch, Minus, Play, Plus } from "@phosphor-icons/react";
import type { Provider, VoiceSettings } from "@/lib/types";
import { SIZES, type Display, type FeedSort, type Theme } from "@/lib/display";

const FEED_SORTS: { id: FeedSort; label: string }[] = [
  { id: "manual", label: "Your order" },
  { id: "latest", label: "Latest post" },
  { id: "az", label: "A–Z" },
];
import VoiceCarousel, { type CarouselVoice } from "./VoiceCarousel";
import { useKeyboardInset } from "./Sheet";
import { DEFAULT_STYLE, PROVIDERS, VOICES, partnerVoice } from "@/lib/voices";
import { isRecorded } from "@/lib/demo";

type Props = {
  open: boolean;
  settings: VoiceSettings;
  onChange: (s: Partial<VoiceSettings>) => void;
  onClose: () => void;
  onPreview: (s: VoiceSettings) => Promise<void>;
  display: Display;
  onDisplay: (d: Display) => void;
  demo?: boolean;
  archived?: number; // how many articles are in the archive
  onArchive?: () => void; // open the archive
};

const THEMES: { id: Theme; label: string; bg: string; ink: string }[] = [
  { id: "system", label: "Auto", bg: "linear-gradient(135deg, #f6f5f1 50%, #0f0f0e 50%)", ink: "" },
  { id: "light", label: "Light", bg: "#f6f5f1", ink: "#171615" },
  { id: "sepia", label: "Sepia", bg: "#f3ebdb", ink: "#3a2e22" },
  { id: "dark", label: "Dark", bg: "#0f0f0e", ink: "#eeece7" },
];

export default function VoiceSheet({ open, settings, onChange, onClose, onPreview, display, onDisplay, demo = false, archived = 0, onArchive }: Props) {
  const panel = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, panel);
  useEffect(() => {
    if (open) requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
  }, [open]);
  const drag = useDragControls();
  const keyboard = useKeyboardInset(open);
  const [style, setStyle] = useState(settings.style);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setStyle(settings.style), [settings.style]);
  const [skip, setSkip] = useState(0);
  useEffect(() => setSkip(introSkip()), [open]);
  useEffect(() => (open ? lockScroll() : undefined), [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // ElevenLabs' voices come from the account, along with how much of the month's allowance is left.
  const [eleven, setEleven] = useState<{ voices?: CarouselVoice[]; left?: number; limit?: number; error?: string } | null>(null);
  useEffect(() => {
    if (!open || settings.provider !== "elevenlabs" || demo) return;
    let gone = false;
    fetch("/api/voices")
      .then((r) => r.json())
      .then((j) => {
        if (gone) return;
        setEleven(j);
        // A voice from the list, if the one remembered isn't on it.
        if (j.voices?.length && !j.voices.some((v: CarouselVoice) => v.id === settings.voice)) onChange({ voice: j.voices[0].id });
      })
      .catch(() => !gone && setEleven({ error: "Couldn’t reach ElevenLabs." }));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settings.provider, demo]);
  const voiceName =
    settings.provider === "elevenlabs" ? (eleven?.voices?.find((v) => v.id === settings.voice)?.name ?? "this voice") : settings.voice;

  /** Each provider keeps its own voice, so switching back finds the one you had. */
  const switchProvider = (p: Provider) => {
    if (p === settings.provider) return;
    try {
      localStorage.setItem(`reader:voice:${settings.provider}`, settings.voice);
    } catch {}
    let voice: string | null = null;
    try {
      voice = localStorage.getItem(`reader:voice:${p}`);
    } catch {}
    onChange({ provider: p, voice: voice ?? (p === "elevenlabs" ? "" : "Charon") });
  };

  const [trying, setTrying] = useState<string | null>(null);
  const preview = async (voice = settings.voice) => {
    setPreviewing(true);
    setTrying(voice);
    setError("");
    try {
      await onPreview({ ...settings, voice, style });
    } catch (err) {
      setError(plainError(err instanceof Error ? err.message : undefined, "Couldn’t play the sample."));
      // Keep the card's wave moving for about the length of the sample.
      await new Promise((r) => setTimeout(r, 4500));
    } finally {
      setPreviewing(false);
      setTrying((t) => (t === voice ? null : t));
    }
  };

  // Get the samples either side ready, so swiping to them plays at once.
  const warmNeighbours = (name: string) => {
    if (demo || settings.provider === "elevenlabs") return;
    const i = VOICES.findIndex((v) => v.name === name);
    [VOICES[i - 1], VOICES[i + 1]].forEach((v) => v && warmSample({ ...settings, voice: v.name, style }));
  };
  useEffect(() => {
    if (open) warmNeighbours(settings.voice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settings.provider]);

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
            className="fixed inset-0 z-50 bg-black/30"
          />
          <motion.div
            key="sheet"
            role="dialog"
            aria-label="Settings"
            aria-modal="true"
            tabIndex={-1}
            ref={panel}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%", transition: { type: "spring", bounce: 0, duration: 0.35 } }}
            transition={{ type: "spring", bounce: 0.08, duration: 0.4 }}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => (info.offset.y > 120 || info.velocity.y > 600) && close()}
            style={keyboard ? { bottom: keyboard, maxHeight: `calc(100dvh - ${keyboard}px - 16px)` } : undefined}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-[28px] bg-surface pb-[max(env(safe-area-inset-bottom),20px)] shadow-float no-scrollbar sm:bottom-4 sm:rounded-[28px]"
          >
            <div
              onPointerDown={(e) => drag.start(e)}
              className="sticky top-0 z-10 touch-none bg-surface px-6 pb-3 pt-3"
            >
              <div className="mx-auto h-1 w-9 rounded-full bg-ink/15" />
              <h2 className="title-serif mt-4 text-[26px] leading-[1.1]">Settings</h2>

            </div>

            <div className="px-6">
              <section className="mt-2">
                <p className="px-1 text-[13px] text-ink-3">Reading</p>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {THEMES.map((t) => {
                    const on = display.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => onDisplay({ ...display, theme: t.id })}
                        aria-pressed={on}
                        aria-label={t.label}
                        className="flex flex-col items-center gap-1.5"
                      >
                        <span
                          className={`grid h-12 w-full place-items-center rounded-2xl text-[17px] ring-1 transition-shadow ${
                            on ? "ring-2 ring-ink" : "ring-line"
                          }`}
                          style={{ background: t.bg, color: t.ink || undefined }}
                        >
                          {t.ink ? <span className="title-serif">Aa</span> : null}
                        </span>
                        <span className={`text-[12px] ${on ? "text-ink" : "text-ink-3"}`}>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="flex h-11 items-center justify-between rounded-full bg-sunk px-1">
                    <button
                      onClick={() => onDisplay({ ...display, size: Math.max(0, display.size - 1) })}
                      disabled={display.size === 0}
                      aria-label="Smaller text"
                      className="hit grid size-9 place-items-center rounded-full text-ink-2 disabled:opacity-30"
                    >
                      <Minus size={16} />
                    </button>
                    <span className="text-[13px] tabular-nums text-ink-2">{SIZES[display.size]} pt</span>
                    <button
                      onClick={() => onDisplay({ ...display, size: Math.min(SIZES.length - 1, display.size + 1) })}
                      disabled={display.size === SIZES.length - 1}
                      aria-label="Larger text"
                      className="hit grid size-9 place-items-center rounded-full text-ink-2 disabled:opacity-30"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 rounded-full bg-sunk p-1">
                    {(["serif", "sans"] as const).map((f) => {
                      const on = display.font === f;
                      return (
                        <button
                          key={f}
                          onClick={() => onDisplay({ ...display, font: f })}
                          aria-pressed={display.font === f}
                          className={`relative z-10 rounded-full text-[14px] transition-colors duration-200 ${
                            on ? "text-ink" : "text-ink-3 hover:text-ink-2"
                          } ${f === "serif" ? "font-serif" : "font-sans"}`}
                        >
                          {on ? (
                            <motion.span
                              layoutId="font-pill"
                              className="absolute inset-0 -z-10 rounded-full bg-[var(--seg)] shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                              transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
                            />
                          ) : null}
                          {f === "serif" ? "Serif" : "Sans"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              <div className="my-6 h-px bg-line" />

              {onArchive ? (
                <>
                  <button
                    onClick={onArchive}
                    className="flex w-full items-center justify-between rounded-full bg-sunk px-5 py-3 text-[15px] text-ink transition-colors hover:bg-mark"
                  >
                    <span>Archive</span>
                    <span className="flex items-center gap-1.5 text-ink-3 tabular-nums">
                      {archived}
                      <CaretRight size={14} />
                    </span>
                  </button>
                  <div className="my-6 h-px bg-line" />
                </>
              ) : null}

              <section>
                <p className="px-1 text-[13px] text-ink-3">Feeds</p>
                <div className="mt-2 grid grid-cols-3 rounded-full bg-sunk p-1">
                  {FEED_SORTS.map((o) => {
                    const on = display.feedSort === o.id;
                    return (
                      <button
                        key={o.id}
                        onClick={() => onDisplay({ ...display, feedSort: o.id })}
                        aria-pressed={on}
                        className={`relative z-10 h-10 rounded-full text-[14px] transition-colors duration-200 ${on ? "text-ink" : "text-ink-3 hover:text-ink-2"}`}
                      >
                        {on ? (
                          <motion.span
                            layoutId="feed-sort-pill"
                            className="absolute inset-0 -z-10 rounded-full bg-[var(--seg)] shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                            transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
                          />
                        ) : null}
                        {o.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 px-1 text-[12px] leading-snug text-ink-3">Press and hold a feed to drag it into your own order.</p>
              </section>

              <div className="my-6 h-px bg-line" />

              <section>
                <p className="px-1 text-[13px] text-ink-3">Playback</p>
                <div className="mt-3 flex items-center justify-between gap-4 px-1">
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
                <div className="mt-4 flex items-center justify-between gap-4 px-1">
                  <div className="min-w-0">
                    <p className="text-[15px]">Change voice each article</p>
                    <p className="mt-0.5 text-[12px] leading-snug text-ink-3">
                      {settings.provider === "elevenlabs"
                        ? "Not with ElevenLabs."
                        : settings.alternate !== false
                          ? `Takes turns between ${settings.voice} and ${partnerVoice(settings.voice)}.`
                          : `Every article in ${settings.voice}.`}
                    </p>
                  </div>
                  <Toggle on={settings.alternate !== false} label="Change voice each article" onClick={() => onChange({ alternate: settings.alternate === false })} />
                </div>
                <p className="mt-5 px-1 text-[15px]">Skip LibriVox intro</p>
                <div className="mt-2 grid grid-cols-4 rounded-full bg-sunk p-1">
                  {INTRO_SKIPS.map((n) => {
                    const on = skip === n;
                    return (
                      <button
                        key={n}
                        aria-pressed={on}
                        onClick={() => {
                          setSkip(n);
                          try {
                            localStorage.setItem("reader:intro-skip", String(n));
                          } catch {}
                        }}
                        className={`relative z-10 h-10 rounded-full text-[14px] transition-colors duration-200 ${on ? "text-ink" : "text-ink-3 hover:text-ink-2"}`}
                      >
                        {on ? (
                          <motion.span
                            layoutId="intro-skip-pill"
                            className="absolute inset-0 -z-10 rounded-full bg-[var(--seg)] shadow-[0_1px_3px_rgb(0_0_0/0.08)]"
                            transition={{ type: "spring", bounce: 0.15, duration: 0.45 }}
                          />
                        ) : null}
                        {n ? `${n} s` : "Off"}
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="my-6 h-px bg-line" />

              <p className="px-1 text-[13px] text-ink-3">Voice</p>
              <div className={`relative mt-2 grid rounded-full bg-sunk p-1 ${demo ? "grid-cols-2" : "grid-cols-3"}`}>
                {(Object.keys(PROVIDERS) as Provider[]).filter((p) => !demo || p !== "elevenlabs").map((p) => (
                  <button
                    key={p}
                    onClick={() => switchProvider(p)}
                    aria-pressed={settings.provider === p}
                    className={`relative z-10 h-10 rounded-full text-[14px] transition-colors duration-200 ${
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
                  {settings.provider === "elevenlabs" && eleven ? (
                    <span className="mt-1 block text-ink-2">
                      {eleven.error
                        ? eleven.error
                        : eleven.left !== undefined
                          ? `About ${Math.floor(eleven.left / 1000)} of ${Math.round((eleven.limit ?? 0) / 1000)} minutes left this month.`
                          : null}
                    </span>
                  ) : null}
                  {demo ? (
                    <span className="mt-1 block text-ink-2">
                      {isRecorded({ ...settings, style })
                        ? `${settings.voice} is recorded for the demo.`
                        : `${settings.voice} isn’t recorded for the demo, so your browser’s voice reads instead. Charon and Kore on Chirp, and Kore on Gemini, are recorded.`}
                    </span>
                  ) : null}
                </motion.p>
              </AnimatePresence>
            
              <div className="mt-4">
                {settings.provider === "elevenlabs" && !eleven?.voices?.length ? null : (
                <VoiceCarousel
                  key={settings.provider}
                  voices={settings.provider === "elevenlabs" ? eleven?.voices : undefined}
                  voice={settings.voice}
                  playing={trying}
                  onPick={(name) => {
                    // Settling on a voice also plays a short sample of it.
                    if (name !== settings.voice) onChange({ voice: name });
                    preview(name);
                    warmNeighbours(name);
                  }}
                />
                )}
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
                onClick={() => preview()}
                disabled={previewing}
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-pill text-[15px] font-medium text-pill-ink transition-transform active:scale-[0.98]"
              >
                {previewing ? (
                  <CircleNotch size={16} className="animate-spin" />
                ) : (
                  <Play size={14} weight="fill" />
                )}
                Hear {voiceName}
              </button>
              {error ? <p className="mt-3 text-center text-[13px] text-ink-2">{error}</p> : null}
            </div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}

const warmed = new Set<string>();
const held: HTMLAudioElement[] = [];

/** Ask the server for a voice's sample (made once, then kept) and pull the audio into the browser's cache. */
function warmSample(s: VoiceSettings) {
  const q = new URLSearchParams({ sample: "1", provider: s.provider, voice: s.voice });
  if (s.provider === "gemini") q.set("style", s.style);
  const url = `/api/tts?${q}`;
  if (warmed.has(url)) return;
  warmed.add(url);
  fetch(url)
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { url?: string } | null) => {
      if (!j?.url) return;
      const a = new Audio();
      a.preload = "auto";
      a.src = j.url;
      a.load();
      held.push(a);
      if (held.length > 6) held.shift();
    })
    .catch(() => warmed.delete(url));
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200 ${on ? "bg-pill" : "bg-ink/15"}`}
    >
      <motion.span
        animate={{ x: on ? 20 : 0 }}
        transition={{ type: "spring", bounce: 0.2, duration: 0.35 }}
        className={`absolute left-[3px] top-[3px] size-6 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.2)] ${on ? "bg-pill-ink" : "bg-surface"}`}
      />
    </button>
  );
}
