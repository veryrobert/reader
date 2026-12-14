"use client";

import { forwardRef, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, X } from "lucide-react";
import Favicon from "./Favicon";
import type { ArticleMeta } from "@/lib/types";
import { savedPosition } from "@/lib/usePlayer";

type Props = {
  articles: ArticleMeta[];
  saving: string | null;
  notice: string;
  onDismissNotice: () => void;
  onSave: (url: string) => Promise<boolean>;
  onOpen: (id: string) => void;
  playingId: string | null;
  demo?: boolean;
};

const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short" });

const Library = forwardRef<HTMLDivElement, Props>(function Library(
  { articles, saving, notice, onDismissNotice, onSave, onOpen, playingId, demo = false },
  ref,
) {
  const [value, setValue] = useState("");
  const [positions, setPositions] = useState<Record<string, number>>({});

  useEffect(() => {
    setPositions(Object.fromEntries(articles.map((a) => [a.id, savedPosition(a.id)])));
  }, [articles]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = value.trim();
    if (!url || saving) return;
    if (await onSave(url)) setValue("");
  };

  const pasteable = /^https?:\/\//.test(value.trim());

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.18 } }}
      className="mx-auto w-full max-w-[680px] px-5 pb-40 pt-[max(env(safe-area-inset-top),20px)] sm:px-8"
    >
      <header className="flex items-baseline justify-between pt-6">
        <h1 className="title-serif text-[34px] leading-none">Reader</h1>
        {demo ? (
          <span className="rounded-full bg-sunk px-2.5 py-1 text-[12px] font-medium text-ink-2">Demo</span>
        ) : (
          <span className="text-[13px] tabular-nums text-ink-3">
            {articles.length} {articles.length === 1 ? "piece" : "pieces"}
          </span>
        )}
      </header>

      <form onSubmit={submit} className="mt-8">
        <div className="flex items-center gap-2 rounded-full bg-surface p-1.5 pl-5 ring-1 ring-line transition-shadow duration-200 focus-within:shadow-float">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={demo ? "Saving links is off in the demo" : "Paste a link to save"}
            disabled={demo}
            className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-ink-3 sm:text-[15px]"
          />
          <motion.button
            type="submit"
            aria-label="Save"
            disabled={!pasteable || Boolean(saving)}
            animate={{ scale: pasteable ? 1 : 0.85, opacity: pasteable ? 1 : 0.25 }}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-pill text-pill-ink disabled:cursor-default"
          >
            <ArrowUp size={18} strokeWidth={1.75} />
          </motion.button>
        </div>
      </form>
      {demo ? (
        <p className="mt-3 px-5 text-[13px] leading-snug text-ink-3">
          The live app reads with Google’s Chirp 3 HD and Gemini voices. The demo plays recordings of a few of them, and your browser’s voice for the rest.
        </p>
      ) : null}

      <AnimatePresence initial={false}>
        {notice ? (
          <motion.div
            key="notice"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 flex items-start justify-between gap-3 px-5 text-[14px] text-ink-2">
              <p>{notice}</p>
              <button onClick={onDismissNotice} aria-label="Dismiss" className="mt-0.5 text-ink-3">
                <X size={15} />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <ul className="mt-8">
        <AnimatePresence initial={false}>
          {saving ? (
            <motion.li
              key="saving"
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="border-t border-line py-5"
            >
              <p className="text-[12px] text-ink-3">{hostOf(saving)}</p>
              <div className="mt-2.5 h-[18px] w-3/4 animate-pulse rounded-full bg-sunk" />
              <div className="mt-2 h-[18px] w-1/2 animate-pulse rounded-full bg-sunk" />
            </motion.li>
          ) : null}

          {articles.map((a, i) => {
            const order = positions[a.id] ?? -1;
            return (
              <motion.li
                key={a.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.03 } }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                className="border-t border-line first:border-t-0"
              >
                <button
                  onClick={() => onOpen(a.id)}
                  className="group -mx-3 flex w-[calc(100%+24px)] items-start gap-4 rounded-2xl px-3 py-5 text-left transition-colors duration-200 hover:bg-mark"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                      <Favicon src={a.favicon} className="size-3.5 rounded-[3px]" />
                      <span className="truncate">{a.site}</span>
                      {playingId === a.id ? <Bars /> : null}
                    </p>
                    <motion.h2
                      layoutId={`title-${a.id}`}
                      className="title-serif mt-1.5 line-clamp-3 text-[21px] leading-[1.22]"
                    >
                      {a.title}
                    </motion.h2>
                    <p className="mt-2 text-[12.5px] tabular-nums text-ink-3">
                      {a.minutes} min · {dateFmt.format(new Date(a.savedAt))}
                      {order > 0 ? " · started" : ""}
                    </p>
                  </div>
                  {a.image ? (
                    <motion.div
                      layoutId={`image-${a.id}`}
                      className="mt-1 size-[76px] shrink-0 overflow-hidden rounded-xl bg-sunk"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={a.image}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover transition-transform duration-500 ease-out-soft group-hover:scale-[1.04]"
                      />
                    </motion.div>
                  ) : null}
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      {!articles.length && !saving ? (
        <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-ink-3">
          Nothing saved yet. Paste a link above, or send one from Safari with the share sheet.
        </p>
      ) : null}
    </motion.div>
  );
});

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Saving";
  }
}

export function Bars({ className = "" }: { className?: string }) {
  return (
    <span className={`ml-1 inline-flex h-2.5 items-end gap-[2px] ${className}`} aria-label="Playing">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-[2px] rounded-full bg-current"
          animate={{ height: ["30%", "100%", "45%", "80%", "30%"] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

export default Library;
