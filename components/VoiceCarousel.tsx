"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { motion } from "motion/react";
import { VOICES as GOOGLE_VOICES } from "@/lib/voices";

const CARD = 168; // px
const GAP = 14;
const STEP = CARD + GAP;

/**
 * Voices as a row of cards. Swipe and the one that settles in the middle is chosen and plays a sample.
 * Cards either side shrink and fade with their distance from the middle, drawn straight to the DOM while scrolling.
 */
export type CarouselVoice = { id: string; name: string; feel: string };
const GOOGLE: CarouselVoice[] = GOOGLE_VOICES.map((v) => ({ id: v.name, name: v.name, feel: v.feel }));

export default function VoiceCarousel({
  voice,
  playing,
  onPick,
  voices = GOOGLE,
}: {
  voice: string;
  playing: string | null;
  onPick: (id: string) => void;
  voices?: CarouselVoice[];
}) {
  const VOICES = voices;
  const scroller = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const settled = useRef(voice);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const index = Math.max(0, VOICES.findIndex((v) => v.id === voice));

  const paint = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const at = el.scrollLeft / STEP;
    cards.current.forEach((c, i) => {
      if (!c) return;
      const d = Math.min(1, Math.abs(i - at));
      c.style.transform = `scale(${1 - d * 0.16})`;
      c.style.opacity = String(1 - d * 0.45);
    });
  }, []);

  // Start on the chosen voice, without animating.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollLeft = index * STEP;
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If the voice changes from elsewhere, follow it.
  useEffect(() => {
    const el = scroller.current;
    if (!el || settled.current === voice) return;
    settled.current = voice;
    el.scrollTo({ left: index * STEP, behavior: "smooth" });
  }, [voice, index]);

  const queued = useRef(false);
  const onScroll = () => {
    if (!queued.current) {
      queued.current = true;
      requestAnimationFrame(() => {
        queued.current = false;
        paint();
      });
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = scroller.current;
      if (!el) return;
      const i = Math.round(el.scrollLeft / STEP);
      const name = VOICES[Math.min(VOICES.length - 1, Math.max(0, i))].id;
      if (name !== settled.current) {
        settled.current = name;
        onPick(name);
      }
    }, 180);
  };

  const goTo = (i: number) => {
    const name = VOICES[i].id;
    if (name === settled.current) return onPick(name); // tap the middle card to hear it again
    scroller.current?.scrollTo({ left: i * STEP, behavior: "smooth" });
  };

  // A window of dots around the current card.
  const dots = 7;
  const start = Math.max(0, Math.min(index - 3, VOICES.length - dots));

  return (
    <div className="-mx-6">
      <div
        ref={scroller}
        onScroll={onScroll}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain py-3"
        style={{ gap: GAP, paddingInline: `calc(50% - ${CARD / 2}px)`, scrollPaddingInline: `calc(50% - ${CARD / 2}px)` }}
      >
        {VOICES.map((v, i) => {
          const on = v.id === voice;
          return (
            <button
              key={v.id}
              ref={(el) => {
                cards.current[i] = el;
              }}
              onClick={() => goTo(i)}
              aria-label={`${v.name}, ${v.feel}`}
              aria-pressed={on}
              className="relative flex shrink-0 snap-center flex-col items-center justify-center rounded-[38px] ring-1 ring-line"
              style={{
                width: CARD,
                height: CARD,
                background: "linear-gradient(180deg, var(--surface) 0%, var(--sunk) 100%)",
                boxShadow: on
                  ? "inset 0 -22px 34px -24px rgb(232 140 92 / 0.42), 0 10px 30px -12px rgb(0 0 0 / 0.25)"
                  : "none",
              }}
            >
              <span className="text-[22px] font-medium tracking-[-0.01em] text-ink">{v.feel}</span>
              <span className="mt-1 text-[12.5px] text-ink-3">{v.name}</span>
              {on || playing === v.id ? <Wave active={on} playing={playing === v.id} /> : null}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-center gap-2" aria-hidden>
        {VOICES.slice(start, start + dots).map((v, k) => {
          const i = start + k;
          const edge = (k === 0 && start > 0) || (k === dots - 1 && start + dots < VOICES.length);
          return (
            <span
              key={v.id}
              className={`rounded-full transition-all duration-300 ${i === index ? "bg-ink/70" : "bg-ink/20"} ${
                edge ? "size-[5px]" : "size-[7px]"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

/** A small waveform at the foot of the card: still when chosen, moving while its sample plays. */
function Wave({ active, playing }: { active: boolean; playing: boolean }) {
  const bars = [0.35, 0.6, 0.9, 0.55, 1, 0.7, 0.4];
  return (
    <span className={`absolute bottom-6 flex h-4 items-center gap-[3px] transition-opacity duration-300 ${active ? "opacity-100" : "opacity-0"}`}>
      {bars.map((h, i) => (
        <motion.span
          key={i}
          className="block h-full w-[2px] origin-center rounded-full bg-ink/45"
          initial={false}
          animate={playing ? { scaleY: [h * 0.4, h, h * 0.5, h * 0.9, h * 0.4] } : { scaleY: h * 0.35 }}
          transition={playing ? { duration: 0.9, repeat: Infinity, delay: i * 0.07, ease: "easeInOut" } : { duration: 0.3 }}
        />
      ))}
    </span>
  );
}
