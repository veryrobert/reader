"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowsClockwise, CaretDoubleLeft, CaretDoubleRight, Minus, Pause, Play, Plus, X } from "@phosphor-icons/react";
import type { Article } from "@/lib/types";
import { localPosition, speedPosition, storeSpeedPosition, type Player } from "@/lib/usePlayer";
import { tokenize } from "@/lib/words";

type Word = { text: string; block: number; w: number; last: boolean };

const WPM_KEY = "reader:wpm";
const MIN = 150;
const MAX = 900;

/** The letter marked in each word: a little left of centre, where the eye tends to land. */
function focusIndex(word: string) {
  const lead = word.match(/^[^\p{L}\p{N}]*/u)?.[0].length ?? 0;
  const core = word.slice(lead).replace(/[^\p{L}\p{N}]+$/u, "");
  const n = core.length;
  const i = n <= 1 ? 0 : n <= 5 ? 1 : n <= 9 ? 2 : n <= 13 ? 3 : 4;
  return Math.min(lead + i, word.length - 1);
}

/** How long a word stays on screen, relative to the base pace. */
function weight(w: Word) {
  let m = 1;
  const core = w.text.replace(/[^\p{L}\p{N}]/gu, "");
  if (core.length > 8) m += 0.3;
  if (/[.!?]["'”’)\]]*$/.test(w.text)) m += 1.2;
  else if (/[,;:—–]["'”’)\]]*$/.test(w.text)) m += 0.6;
  if (w.last) m += 1;
  return m;
}

export default function SpeedReader({
  article,
  startBlock,
  resume = false,
  player,
  onClose,
}: {
  article: Article;
  startBlock: number;
  resume?: boolean;
  player: Player;
  onClose: (block: number) => void;
}) {
  const words = useMemo(() => {
    const out: Word[] = [];
    article.blocks.forEach((b, block) => {
      if (b.type === "img" || b.type === "pre") return;
      const toks = tokenize(b.text).filter((t) => t.word >= 0);
      toks.forEach((t, i) => out.push({ text: t.text, block, w: t.word, last: i === toks.length - 1 }));
    });
    return out;
  }, [article]);

  const live = player.article?.id === article.id && player.status !== "idle";
  const voicePlaying = live && (player.status === "playing" || player.status === "loading");

  // Pick up where the speed reader was left, unless the voice or the page has moved on since.
  const [pos, setPos] = useState(() => {
    const fromBlock = Math.max(0, words.findIndex((w) => w.block >= startBlock));
    if (resume) {
      const saved = speedPosition(article.id);
      // Closing the speed reader also saves a paragraph position a moment later, so allow a little slack.
      if (saved.word >= 0 && saved.word < words.length && saved.at + 2000 >= localPosition(article.id).at) return saved.word;
    }
    return fromBlock;
  });
  const [running, setRunning] = useState(false);
  const started = useRef(0);
  const [wpm, setWpm] = useState(() => {
    try {
      return Number(localStorage.getItem(WPM_KEY)) || 350;
    } catch {
      return 350;
    }
  });

  // While the voice is reading this article, follow it word for word, reading the audio clock every frame.
  const lookup = useMemo(() => new Map(words.map((w, i) => [`${w.block}:${w.w}`, i])), [words]);
  const wordNow = player.wordNow;
  useEffect(() => {
    if (!live) return;
    let frame = 0;
    let last = -1;
    const tick = () => {
      const n = wordNow();
      if (n && n.id === article.id && n.word >= 0) {
        const i = lookup.get(`${n.index}:${n.word}`);
        if (i !== undefined && i !== last) {
          last = i;
          setPos(i);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [live, wordNow, lookup, article.id]);

  // Otherwise run on its own clock.
  useEffect(() => {
    if (!running || live) return;
    if (pos >= words.length - 1) {
      setRunning(false);
      return;
    }
    // Ease in over the first few words after starting, then hold the chosen pace.
    const ramp = started.current < 4 ? 1.6 - started.current * 0.15 : 1;
    started.current++;
    const t = setTimeout(() => setPos((p) => p + 1), (60_000 / wpm) * weight(words[pos]) * ramp);
    return () => clearTimeout(t);
  }, [running, live, pos, wpm, words]);

  useEffect(() => {
    if (running) started.current = 0;
  }, [running]);

  useEffect(() => {
    try {
      localStorage.setItem(WPM_KEY, String(wpm));
    } catch {}
  }, [wpm]);

  const playing = live ? voicePlaying : running;
  const toggle = useCallback(() => (live ? player.toggle() : setRunning((r) => !r)), [live, player]);

  /** Back to the start of the sentence, or the one before if already there. */
  const rewind = useCallback(() => {
    let i = Math.max(0, pos - 1);
    while (i > 0 && !/[.!?]["'”’)\]]*$/.test(words[i - 1].text) && !words[i - 1].last) i--;
    if (live) player.listen(article, words[i].block);
    setPos(i);
  }, [pos, words, live, player, article]);

  /** On to the start of the next sentence. */
  const forward = useCallback(() => {
    let i = pos;
    while (i < words.length - 1 && !/[.!?]["'”’)\]]*$/.test(words[i].text) && !words[i].last) i++;
    i = Math.min(words.length - 1, i + 1);
    if (live) player.listen(article, words[i].block);
    setPos(i);
  }, [pos, words, live, player, article]);

  const close = useCallback(() => {
    storeSpeedPosition(article.id, pos);
    onClose(words[pos]?.block ?? startBlock);
  }, [onClose, words, pos, startBlock, article.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowLeft") rewind();
      else if (e.key === "ArrowUp") setWpm((v) => Math.min(MAX, v + 25));
      else if (e.key === "ArrowDown") setWpm((v) => Math.max(MIN, v - 25));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, toggle, rewind, forward]);

  // Keep the page behind still.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const word = words[pos]?.text ?? "";
  const f = focusIndex(word);

  // Shift each word so the middle of its marked letter lands exactly on the tick.
  const frameRef = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLParagraphElement>(null);
  const leadRef = useRef<HTMLSpanElement>(null);
  const focusRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const el = wordRef.current;
    if (!frame || !el || !leadRef.current || !focusRef.current) return;
    const anchor = frame.clientWidth * 0.38;
    const x = anchor - leadRef.current.offsetWidth - focusRef.current.offsetWidth / 2;
    el.style.transform = `translateX(${x}px)`;
  });
  const remaining = Math.max(0, Math.ceil((words.length - pos) / wpm));

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[45] flex flex-col bg-bg pb-[max(env(safe-area-inset-bottom),16px)] pt-[env(safe-area-inset-top)]"
    >
      <div className="flex h-14 items-center justify-between px-3">
        <button
          onClick={close}
          aria-label="Close speed reader"
          className="grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
        >
          <X size={19} />
        </button>
        <div className="flex items-center gap-1">
          <p className="text-[12.5px] tabular-nums text-ink-3">
            {live ? (player.exact ? "Synced to the voice" : "Following the voice") : `${wpm} wpm · ${remaining} min left`}
          </p>
          {/* Exact timing: each paragraph's audio is run through Speech-to-Text once, which costs per minute. */}
          <button
            onClick={() => player.setExact(!player.exact)}
            aria-label={player.exact ? "Turn off exact word sync" : "Turn on exact word sync"}
            aria-pressed={player.exact}
            className={`grid size-10 place-items-center rounded-full transition-colors ${
              player.exact ? "text-[var(--focus)]" : "text-ink-3 hover:bg-mark hover:text-ink"
            }`}
          >
            <ArrowsClockwise size={19} weight={player.exact ? "bold" : "regular"} />
          </button>
        </div>
      </div>

      <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="relative flex flex-1 items-center justify-center outline-none">
        {/* The frame: the marked letter of every word sits at the same point, a little left of centre,
            so the eye never moves. Lines above and below, with a tick at that point. */}
        <div className="relative w-full max-w-[420px] px-6">
          <div className="relative border-y border-line py-7">
            <span className="absolute left-[38%] top-0 h-3 w-px bg-ink/30" />
            <span className="absolute bottom-0 left-[38%] h-3 w-px bg-ink/30" />
            <div ref={frameRef} className="relative h-[44px] overflow-visible">
              <p
                ref={wordRef}
                aria-live="off"
                className="title-serif absolute left-0 top-0 whitespace-pre leading-none will-change-transform"
                style={{ fontSize: word.length > 14 ? `${Math.max(26, 44 * (14 / word.length))}px` : "44px" }}
              >
                <span ref={leadRef}>{word.slice(0, f)}</span>
                <span ref={focusRef} className="text-[var(--focus)]">
                  {word[f] ?? ""}
                </span>
                <span>{word.slice(f + 1)}</span>
              </p>
            </div>
          </div>
        </div>
        {!playing && pos === 0 ? (
          <span className="absolute bottom-10 text-[13px] text-ink-3">Tap to start</span>
        ) : null}
      </button>

      <div className="mx-auto w-full max-w-[520px] px-6">
        <div className="relative h-[3px] overflow-hidden rounded-full bg-sunk">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-ink/40"
            style={{ width: `${words.length ? (pos / (words.length - 1)) * 100 : 0}%` }}
          />
        </div>
      </div>

      <div className="mt-5 flex justify-center px-3 pb-2">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center rounded-full bg-pill p-1.5 text-pill-ink shadow-float">
          <div className="flex items-center justify-end gap-0.5">
            <PillButton label="Back a sentence" onClick={rewind}>
              <CaretDoubleLeft size={20} />
            </PillButton>
            <PillButton label="Slower" onClick={() => setWpm((v) => Math.max(MIN, v - 25))} disabled={live}>
              <Minus size={20} />
            </PillButton>
          </div>
          <button
            onClick={toggle}
            aria-label={playing ? "Pause" : "Play"}
            className="mx-1.5 grid size-12 place-items-center rounded-full bg-pill-ink text-pill transition-transform duration-150 active:scale-95"
          >
            {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" className="translate-x-[1px]" />}
          </button>
          <div className="flex items-center justify-start gap-0.5">
            <PillButton label="Faster" onClick={() => setWpm((v) => Math.min(MAX, v + 25))} disabled={live}>
              <Plus size={20} />
            </PillButton>
            <PillButton label="Forward a sentence" onClick={forward}>
              <CaretDoubleRight size={20} />
            </PillButton>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function PillButton({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid size-11 place-items-center rounded-full text-pill-ink-2 transition-colors hover:text-pill-ink active:scale-95 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
