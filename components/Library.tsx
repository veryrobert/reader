"use client";

import { forwardRef, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Plus, Rss, X } from "lucide-react";
import Favicon from "./Favicon";
import type { ArticleMeta, ArticleState, Feed, FeedItem } from "@/lib/types";

export type Tab = "queue" | "archive" | "feeds";

type Props = {
  tab: Tab;
  onTab: (t: Tab) => void;
  counts: Record<Tab, number>;
  articles: ArticleMeta[];
  states: Record<string, ArticleState>;
  feeds: Feed[];
  onFeeds: (feeds: Feed[]) => void;
  saving: string | null;
  notice: string;
  onDismissNotice: () => void;
  onSave: (url: string, opts?: { openAfter?: boolean }) => Promise<boolean>;
  onOpen: (id: string) => void;
  playingId: string | null;
  demo?: boolean;
};

const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short" });

const Library = forwardRef<HTMLDivElement, Props>(function Library(
  {
    tab,
    onTab,
    counts,
    articles,
    states,
    feeds,
    onFeeds,
    saving,
    notice,
    onDismissNotice,
    onSave,
    onOpen,
    playingId,
    demo = false,
  },
  ref,
) {
  const [value, setValue] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = value.trim();
    if (!url || saving) return;
    if (await onSave(url)) setValue("");
  };

  const pasteable = /^https?:\/\//.test(value.trim());
  const shown = articles.filter((a) => Boolean(states[a.id]?.archived) === (tab === "archive"));
  const anyHighlights = articles.some((a) => states[a.id]?.highlights?.length);
  const tabs: Tab[] = demo ? ["queue", "archive"] : ["queue", "archive", "feeds"];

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
        ) : null}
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

      <nav className="mt-7 flex gap-1" aria-label="Library sections">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => onTab(t)}
            className={`relative h-9 rounded-full px-3.5 text-[14px] transition-colors duration-200 ${
              tab === t ? "text-pill-ink" : "text-ink-3 hover:text-ink-2"
            }`}
          >
            {tab === t ? (
              <motion.span layoutId="library-tab" className="absolute inset-0 rounded-full bg-pill" />
            ) : null}
            <span className="relative">
              {t === "queue" ? "Queue" : t === "archive" ? "Archive" : "Feeds"}
              {t !== "feeds" && counts[t] ? (
                <span className={`ml-1.5 tabular-nums ${tab === t ? "text-pill-ink-2" : "text-ink-3"}`}>{counts[t]}</span>
              ) : null}
            </span>
          </button>
        ))}
      </nav>

      {tab === "feeds" ? (
        <Feeds feeds={feeds} onFeeds={onFeeds} articles={articles} onSave={onSave} onOpen={onOpen} />
      ) : (
        <>
          <ul className="mt-4">
            <AnimatePresence initial={false}>
              {saving && tab === "queue" ? (
                <motion.li
                  key="saving"
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="py-5"
                >
                  <p className="text-[12px] text-ink-3">{hostOf(saving)}</p>
                  <div className="mt-2.5 h-[18px] w-3/4 animate-pulse rounded-full bg-sunk" />
                  <div className="mt-2 h-[18px] w-1/2 animate-pulse rounded-full bg-sunk" />
                </motion.li>
              ) : null}

              {shown.map((a, i) => (
                <motion.li
                  key={a.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.03 } }}
                  exit={{ opacity: 0, transition: { duration: 0.15 } }}
                  className="border-t border-line first:border-t-0"
                >
                  <Row a={a} state={states[a.id]} playing={playingId === a.id} onOpen={onOpen} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>

          {!shown.length && !saving ? (
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-ink-3">
              {tab === "archive"
                ? "Finished articles move here."
                : "Nothing to read. Paste a link above, send one from Safari with the share sheet, or add a feed."}
            </p>
          ) : null}

          {anyHighlights && !demo ? (
            <a
              href="/api/highlights"
              download
              className="mt-10 inline-block text-[13px] text-ink-3 underline decoration-ink/20 underline-offset-4 hover:text-ink-2"
            >
              Export all highlights as Markdown
            </a>
          ) : null}
        </>
      )}
    </motion.div>
  );
});

function Row({
  a,
  state,
  playing,
  onOpen,
}: {
  a: ArticleMeta;
  state?: ArticleState;
  playing: boolean;
  onOpen: (id: string) => void;
}) {
  const progress = state?.progress ?? 0;
  const finished = Boolean(state?.finishedAt);
  const notes = state?.highlights?.length ?? 0;
  return (
    <button
      onClick={() => onOpen(a.id)}
      className="group -mx-3 flex w-[calc(100%+24px)] items-start gap-4 rounded-2xl px-3 py-5 text-left transition-colors duration-200 hover:bg-mark"
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
          <Favicon src={a.favicon} className="size-3.5 rounded-[3px]" />
          <span className="truncate">{a.site}</span>
          {playing ? <Bars /> : null}
        </p>
        <motion.h2 layoutId={`title-${a.id}`} className="title-serif mt-1.5 line-clamp-3 text-[21px] leading-[1.22]">
          {a.title}
        </motion.h2>
        <p className="mt-2 flex items-center gap-2 text-[12.5px] tabular-nums text-ink-3">
          <span>
            {a.minutes} min · {dateFmt.format(new Date(a.savedAt))}
            {notes ? ` · ${notes} highlight${notes === 1 ? "" : "s"}` : ""}
          </span>
          {finished ? (
            <span>· Finished</span>
          ) : progress > 0 ? (
            <span className="flex items-center gap-1.5">
              <span className="relative h-[3px] w-10 overflow-hidden rounded-full bg-sunk">
                <span className="absolute inset-y-0 left-0 rounded-full bg-ink-3" style={{ width: `${Math.round(progress * 100)}%` }} />
              </span>
              {Math.round(progress * 100)}%
            </span>
          ) : null}
        </p>
      </div>
      {a.image ? (
        <motion.div layoutId={`image-${a.id}`} className="mt-1 size-[76px] shrink-0 overflow-hidden rounded-xl bg-sunk">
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
  );
}

function Feeds({
  feeds,
  onFeeds,
  articles,
  onSave,
  onOpen,
}: {
  feeds: Feed[];
  onFeeds: (f: Feed[]) => void;
  articles: ArticleMeta[];
  onSave: (url: string, opts?: { openAfter?: boolean }) => Promise<boolean>;
  onOpen: (id: string) => void;
}) {
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);

  const load = () =>
    fetch("/api/feeds")
      .then((r) => r.json())
      .then((d: { items: FeedItem[]; errors: string[]; feeds: Feed[] }) => {
        setItems(d.items);
        setErrors(d.errors);
        onFeeds(d.feeds);
      })
      .catch(() => setItems([]));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/feeds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: value.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Couldn't add that feed.");
      onFeeds(json.feeds);
      setValue("");
      setAdding(false);
      setItems(null);
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Couldn't add that feed.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (url: string) => {
    const res = await fetch(`/api/feeds?url=${encodeURIComponent(url)}`, { method: "DELETE" });
    const json = await res.json().catch(() => null);
    if (json?.feeds) {
      onFeeds(json.feeds);
      setItems((list) => list?.filter((i) => i.feed !== url) ?? null);
    }
  };

  const savedByUrl = new Map(articles.map((a) => [a.url, a.id]));
  const time = (s?: string) => (s && !Number.isNaN(Date.parse(s)) ? dateFmt.format(new Date(s)) : "");

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {feeds.map((f) => (
          <span key={f.url} className="flex h-8 items-center gap-1 rounded-full bg-sunk pl-3 pr-1 text-[13px] text-ink-2">
            {f.title}
            <button
              onClick={() => remove(f.url)}
              aria-label={`Remove ${f.title}`}
              className="grid size-6 place-items-center rounded-full text-ink-3 hover:text-ink"
            >
              <X size={13} />
            </button>
          </span>
        ))}
        <button
          onClick={() => setAdding((v) => !v)}
          className="flex h-8 items-center gap-1 rounded-full px-3 text-[13px] text-ink-2 ring-1 ring-line hover:text-ink"
        >
          <Plus size={14} /> Add feed
        </button>
      </div>

      <AnimatePresence initial={false}>
        {adding || !feeds.length ? (
          <motion.form
            key="add"
            onSubmit={add}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 flex items-center gap-2 rounded-full bg-surface p-1.5 pl-5 ring-1 ring-line">
              <input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="A site or feed address"
                className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-ink-3 sm:text-[15px]"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-10 shrink-0 rounded-full bg-pill px-4 text-[14px] font-medium text-pill-ink disabled:opacity-50"
              >
                {busy ? "Adding…" : "Add"}
              </button>
            </div>
            <p className="mt-2 px-5 text-[13px] text-ink-3">
              {message || "Paste a blog or news site’s address and Reader finds its feed."}
            </p>
          </motion.form>
        ) : null}
      </AnimatePresence>

      {errors.length ? (
        <p className="mt-4 text-[13px] text-ink-3">Couldn’t load: {errors.join(", ")}</p>
      ) : null}

      <ul className="mt-4">
        {items === null && feeds.length
          ? [0, 1, 2].map((k) => (
              <li key={k} className="py-5">
                <div className="h-3 w-24 animate-pulse rounded-full bg-sunk" />
                <div className="mt-3 h-[18px] w-3/4 animate-pulse rounded-full bg-sunk" />
              </li>
            ))
          : items?.map((it) => {
              const savedId = savedByUrl.get(it.url);
              return (
                <li key={it.url} className="border-t border-line first:border-t-0">
                  <button
                    onClick={async () => {
                      if (savedId) return onOpen(savedId);
                      setSavingUrl(it.url);
                      await onSave(it.url, { openAfter: true });
                      setSavingUrl(null);
                    }}
                    className="-mx-3 flex w-[calc(100%+24px)] items-start gap-3 rounded-2xl px-3 py-4 text-left transition-colors duration-200 hover:bg-mark"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                        <Rss size={11} />
                        <span className="truncate">{it.feedTitle}</span>
                        {time(it.published) ? <span>· {time(it.published)}</span> : null}
                      </p>
                      <h3 className="title-serif mt-1 text-[19px] leading-[1.25]">{it.title}</h3>
                      {it.summary ? <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-ink-3">{it.summary}</p> : null}
                    </div>
                    <span className="mt-6 shrink-0 text-[12px] text-ink-3">
                      {savingUrl === it.url ? "Saving…" : savedId ? "Saved" : "Save"}
                    </span>
                  </button>
                </li>
              );
            })}
      </ul>
      {items && !items.length && feeds.length ? (
        <p className="mt-4 text-[15px] text-ink-3">Nothing new in your feeds.</p>
      ) : null}
    </div>
  );
}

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
