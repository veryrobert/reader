"use client";

import { plainError } from "@/lib/plain";
import Img from "./Img";
import { forwardRef, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, Reorder, animate, motion, useDragControls, useMotionValue, useTransform, type Variants } from "motion/react";
import { Archive, ArrowUp, BookOpen, CaretLeft, CaretRight, Check, ClipboardText, Compass, DownloadSimple, FilePdf, MagnifyingGlass, Play, Plus, Queue, RssSimple, SlidersHorizontal, Trash, TrayArrowUp, X } from "@phosphor-icons/react";
import Favicon from "./Favicon";
import Sheet from "./Sheet";
import AddButton from "./AddButton";
import VideoSheet from "./VideoSheet";
import FeedThumb from "./FeedThumb";
import Discover from "./Discover";
import Books from "./Books";
import { sameUrl } from "@/lib/urls";
import { useScrollChrome } from "@/lib/useScrollChrome";
import CoverArt, { coverPairs, usesCoverArt } from "./CoverArt";
import type { ArticleMeta, ArticleState, Feed, FeedItem } from "@/lib/types";
import { isBook } from "@/lib/types";
import type { FeedSort } from "@/lib/display";

export type Tab = "queue" | "library" | "archive" | "discover" | "feeds";

type Props = {
  tab: Tab;
  onTab: (t: Tab) => void;
  counts: Record<Tab, number>;
  articles: ArticleMeta[];
  states: Record<string, ArticleState>;
  feeds: Feed[];
  onFeeds: (feeds: Feed[]) => void;
  feedSort: FeedSort;
  onFeedSort: (sort: FeedSort) => void;
  saving: string | null;
  notice: string;
  onDismissNotice: () => void;
  onSave: (url: string, opts?: { openAfter?: boolean; feed?: string; extra?: Record<string, string>; speak?: boolean }) => Promise<boolean>;
  onPreview: (item: { url: string; title: string; site?: string; image?: string; feed?: string }) => void;
  onSaveFile: (file: File) => Promise<boolean>;
  onOpen: (id: string) => void;
  onArchive: (id: string) => void;
  onDelete: (id: string) => void;
  onSettings: () => void;
  playingId: string | null;
  demo?: boolean;
};

const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short" });

/** Books you've saved from the Library: the ones you're partway through, and all of them. */
function yourBooks(articles: ArticleMeta[], states: Record<string, ArticleState>) {
  const books = articles.filter((a) => (a.domain === "gutenberg.org" || a.domain === "librivox.org") && !states[a.id]?.archived);
  const shelf = (a: ArticleMeta) => ({
    title: a.title,
    author: a.author ?? "",
    cover: a.image,
    article: a.id,
    // Its catalogue numbers, so a search can tell it's already yours.
    gutenberg: Number(a.url.match(/gutenberg\.org\/ebooks\/(\d+)/)?.[1]) || undefined,
  });
  // Started means read or listened to a little, not just opened.
  const begun = (s?: ArticleState) => (s?.progress ?? 0) >= 0.02 || (s?.chapter ?? 0) > 0 || (s?.at ?? 0) > 120;
  const started = books.filter((a) => begun(states[a.id])).sort((x, y) => (states[y.id]?.updatedAt ?? "").localeCompare(states[x.id]?.updatedAt ?? ""));
  // A book saved twice (as text and as a recording) shows once.
  const once = (list: ArticleMeta[]) => {
    const seen = new Set<string>();
    return list.filter((a) => {
      const k = `${a.title.toLowerCase().replace(/^(the|a|an) /, "")}|${(a.author ?? "").toLowerCase()}`;
      return !seen.has(k) && Boolean(seen.add(k));
    });
  };
  return { continue: once(started).map(shelf), mine: once(books).map(shelf) };
}

/** A book's length: its recording if it has one, else its reading time, in hours. */
const bookLength = (a: ArticleMeta) => {
  const minutes = a.duration ? a.duration / 60 : a.minutes;
  return minutes < 90 ? `${Math.round(minutes)} min` : `${Math.round(minutes / 60)} h`;
};

const TAB_NAMES: Record<Tab, string> = { queue: "Queue", library: "Library", archive: "Archive", discover: "Discover", feeds: "Feeds" };

const Library = memo(
  forwardRef<HTMLDivElement, Props>(function Library(
  {
    tab,
    onTab,
    counts,
    articles,
    states,
    feeds,
    onFeeds,
    feedSort,
    onFeedSort,
    saving,
    notice,
    onDismissNotice,
    onSave,
    onPreview,
    onSaveFile,
    onOpen,
    onArchive,
    onDelete,
    onSettings,
    playingId,
    demo = false,
  },
  ref,
) {
  const [value, setValue] = useState("");
  const [swiped, setSwiped] = useState<string | null>(null);
  const onSwipe = useCallback((id: string, open: boolean) => setSwiped(open ? id : null), []);

  const [adding, setAdding] = useState(false);
  const [addingFeed, setAddingFeed] = useState(false);
  useScrollChrome();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = value.trim();
    if (!url || saving) return;
    setAdding(false);
    if (tab !== "queue") onTab("queue");
    if (await onSave(url)) setValue("");
  };

  const pasteClipboard = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      const url = text.match(/https?:\/\/\S+/)?.[0];
      if (!url) return setValue(text);
      setValue("");
      setAdding(false);
      if (tab !== "queue") onTab("queue");
      await onSave(url);
    } catch {}
  };

  const tabButton = (t: Tab) => (
    <TabButton key={t} on={tab === t} onClick={() => onTab(t)} label={TAB_NAMES[t]}>
      {t === "queue" ? (
        <Queue size={23} weight={tab === t ? "fill" : "regular"} />
      ) : t === "library" ? (
        <BookOpen size={23} weight={tab === t ? "fill" : "regular"} />
      ) : t === "archive" ? (
        <Archive size={23} weight={tab === t ? "fill" : "regular"} />
      ) : t === "discover" ? (
        <Compass size={23} weight={tab === t ? "fill" : "regular"} />
      ) : (
        <RssSimple size={22} weight={tab === t ? "bold" : "regular"} />
      )}
    </TabButton>
  );

  const pasteable = /^https?:\/\//.test(value.trim());
  const [find, setFind] = useState("");
  const words = tab === "archive" ? find.toLowerCase().split(/\s+/).filter(Boolean) : [];
  const shown = articles.filter((a) =>
    tab === "archive"
      ? Boolean(states[a.id]?.archived) && words.every((w) => `${a.title} ${a.site} ${a.domain}`.toLowerCase().includes(w))
      : !states[a.id]?.archived && !isBook(a),
  );
  const yours = useMemo(() => yourBooks(articles, states), [articles, states]);
  // Offered under a list only when something in it has highlights.
  // Tabs either side of the add button.
  // The archive opens from Settings, so it has no tab of its own.
  const left: Tab[] = ["queue", "library"];
  const right: Tab[] = ["discover", "feeds"];

  // Tabs slide toward the side they sit on in the bar.
  const order: Tab[] = ["queue", "library", "discover", "feeds", "archive"];
  const prevTab = useRef(tab);
  const tabDirection = Math.sign(order.indexOf(tab) - order.indexOf(prevTab.current)) || 0;
  useEffect(() => {
    prevTab.current = tab;
  }, [tab]);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.25, ease: EASE_OUT } }}
      exit={{ opacity: 0, transition: { duration: 0.32, ease: EASE_OUT } }}
      className={`mx-auto w-full ${tab === "library" ? "max-w-[1240px]" : "max-w-[680px]"} px-5 pb-40 pt-[max(env(safe-area-inset-top),20px)] sm:px-8`}
    >
      <header className="flex items-center justify-between pt-6">
        {tab === "archive" ? (
          <button
            onClick={() => onTab("queue")}
            aria-label="Back to the queue"
            className="-ml-2 mr-1 grid size-10 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
          >
            <CaretLeft size={20} />
          </button>
        ) : null}
        <AnimatePresence mode="wait" initial={false}>
          <motion.h1
            key={tab}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE } }}
            exit={{ opacity: 0, y: -3, transition: { duration: 0.2, ease: EASE_OUT } }}
            className="title-serif mr-auto text-[34px] leading-none"
          >
            {tab === "queue" ? "Reader" : TAB_NAMES[tab]}
          </motion.h1>
        </AnimatePresence>
        <div className="flex items-center gap-2">
          {demo ? (
            <span className="rounded-full bg-sunk px-2.5 py-1 text-[12px] font-medium text-ink-2">Demo</span>
          ) : null}
          <button
            onClick={onSettings}
            aria-label="Settings"
            className="hit -mr-2 grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
          >
            <SlidersHorizontal size={20} />
          </button>
        </div>
      </header>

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
                <X size={16} />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="mt-4" />

      <AnimatePresence mode="popLayout" initial={false} custom={tabDirection}>
        <motion.div
          key={tab}
          custom={tabDirection}
          variants={TAB_MOTION}
          initial="enter"
          animate="center"
          exit="leave"
        >
        {tab === "library" ? (
          <>
            <Books onSave={onSave} onOpen={onOpen} yours={yours} />
            <HighlightList articles={articles} states={states} onOpen={onOpen} demo={demo} />
          </>
        ) : tab === "discover" ? (
          <Discover articles={articles} onSave={onSave} onOpen={onOpen} onPreview={onPreview} demo={demo} />
        ) : tab === "feeds" ? (
          <Feeds
            feeds={feeds}
            onFeeds={onFeeds}
            articles={articles}
            onSave={onSave}
            onOpen={onOpen}
            onPreview={onPreview}
            adding={addingFeed}
            onAdding={setAddingFeed}
            sort={feedSort}
            onSort={onFeedSort}
            demo={demo}
          />
        ) : (
          <>
            {tab === "archive" ? (
              <input
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Search"
                aria-label="Search the archive"
                className="mt-5 h-11 w-full rounded-full bg-sunk px-5 text-[15px] outline-none placeholder:text-ink-3"
              />
            ) : null}
            <ul className="mt-4">
              <AnimatePresence initial={false}>
                {saving && tab === "queue" ? (
                  <motion.li
                    key="saving"
                    layout
                    layoutDependency={shown.length}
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
                    layoutDependency={shown.length}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.03 } }}
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                    className="border-t border-line first:border-t-0"
                  >
                    <Row
                      a={a}
                      state={states[a.id]}
                      playing={playingId === a.id}
                      onOpen={onOpen}
                      onArchive={onArchive}
                      onDelete={onDelete}
                      open={swiped === a.id}
                      onSwipe={onSwipe}
                    />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
  
            {!shown.length && !saving ? (
              <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-ink-3">
                {tab === "archive"
                  ? words.length
                    ? "Nothing matches."
                    : "Finished articles move here."
                  : "Nothing to read. Tap + to add a link, send one from Safari with the share sheet, or follow a feed."}
              </p>
            ) : null}
  
          </>
        )}
        </motion.div>
      </AnimatePresence>

      <nav
        aria-label="Library sections"
        className="chrome fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[max(env(safe-area-inset-bottom),8px)]"
      >
        <div className="mx-auto grid h-[52px] max-w-[520px] grid-cols-[1fr_auto_1fr] items-stretch px-2">
          <div className="flex items-stretch justify-around">{left.map(tabButton)}</div>
          <div className="grid place-items-center px-3">
            <button
              onClick={() => (tab === "feeds" ? setAddingFeed(true) : setAdding(true))}
              aria-label={tab === "feeds" ? "Add a feed" : "Add an article"}
              className="grid size-11 place-items-center rounded-full bg-pill text-pill-ink shadow-float transition-transform duration-150 active:scale-95"
            >
              <Plus size={20} weight="bold" />
            </button>
          </div>
          <div className="flex items-stretch justify-around">{right.map(tabButton)}</div>
        </div>
      </nav>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add">
        <form onSubmit={submit} className="mt-2">
          <div className="flex items-center gap-2 rounded-full bg-sunk p-1.5 pl-5">
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={demo ? "Saving links is off in the demo" : "Paste a link"}
              disabled={demo}
              className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-ink-3 sm:text-[15px]"
            />
            <motion.button
              type="submit"
              aria-label="Add"
              disabled={!pasteable || Boolean(saving)}
              animate={{ scale: pasteable ? 1 : 0.85, opacity: pasteable ? 1 : 0.25 }}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-pill text-pill-ink disabled:cursor-default"
            >
              <ArrowUp size={18} weight="bold" />
            </motion.button>
          </div>
        </form>
        {demo ? (
          <p className="mt-3 px-1 text-[13px] leading-snug text-ink-3">
            The live app reads with Google’s Chirp 3 HD and Gemini voices. The demo plays recordings of a few of them, and your browser’s voice for the rest.
          </p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={pasteClipboard}
                className="flex h-11 items-center justify-center gap-2 rounded-full text-[14px] text-ink-2 ring-1 ring-line hover:text-ink"
              >
                <ClipboardText size={17} />
                Paste link
              </button>
              <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full text-[14px] text-ink-2 ring-1 ring-line hover:text-ink">
                <FilePdf size={17} />
                Add a PDF
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setAdding(false);
                    onSaveFile(file);
                  }}
                />
              </label>
            </div>
            <p className="mt-4 px-1 pb-2 text-[13px] leading-snug text-ink-3">
              In Safari you can also use Share, then Save to Reader.
            </p>
          </>
        )}
      </Sheet>
    </motion.div>
  );
  }),
);

function TabButton({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-current={on ? "page" : undefined}
      className={`flex min-w-16 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors duration-200 ${
        on ? "text-ink" : "text-ink-3 hover:text-ink-2"
      }`}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

const REVEAL = 84;

const Row = memo(function Row({
  a,
  state,
  playing,
  onOpen,
  onArchive,
  onDelete,
  open,
  onSwipe,
}: {
  a: ArticleMeta;
  state?: ArticleState;
  playing: boolean;
  onOpen: (id: string) => void;
  onArchive: (id: string) => void;
  onDelete: (id: string) => void;
  open: boolean;
  onSwipe: (id: string, open: boolean) => void;
}) {
  const progress = state?.progress ?? 0;
  const finished = Boolean(state?.finishedAt);
  const notes = state?.highlights?.length ?? 0;
  const archived = Boolean(state?.archived);
  const x = useMotionValue(0);
  const dragged = useRef(false);
  const leftOpacity = useTransform(x, [0, 30], [0, 1]);
  const rightOpacity = useTransform(x, [-30, 0], [1, 0]);
  const spring = { type: "spring", bounce: 0, duration: 0.35 } as const;

  // Another row opened, or this one was closed from outside.
  useEffect(() => {
    if (!open && x.get() !== 0) animate(x, 0, spring);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const settle = (to: number) => {
    animate(x, to, spring);
    onSwipe(a.id, to !== 0);
  };

  const archive = () => {
    animate(x, window.innerWidth, { ...spring, duration: 0.3 }).then(() => onArchive(a.id));
    onSwipe(a.id, false);
  };

  return (
    <div className="relative -mx-3 overflow-hidden rounded-2xl">
      {/* Swipe right: archive. */}
      <motion.button
        style={{ opacity: leftOpacity }}
        onClick={archive}
        tabIndex={-1}
        aria-label={archived ? "Move back to queue" : "Archive"}
        className="absolute inset-y-0 left-0 flex w-full items-center rounded-2xl bg-pill pl-[32px] text-pill-ink"
      >
        {archived ? <TrayArrowUp size={20} /> : <Archive size={20} />}
      </motion.button>
      {/* Swipe left: delete, which needs a tap. */}
      <motion.button
        style={{ opacity: rightOpacity }}
        onClick={() => onDelete(a.id)}
        tabIndex={-1}
        aria-label="Delete"
        className="absolute inset-y-0 right-0 flex w-full items-center justify-end rounded-2xl bg-[var(--focus)] pr-[32px] text-white"
      >
        <Trash size={20} />
      </motion.button>

      <motion.div
        style={{ x }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -REVEAL, right: REVEAL }}
        dragElastic={{ left: 0.15, right: 0.9 }}
        dragMomentum={false}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={(_, info) => {
          const dx = x.get();
          setTimeout(() => (dragged.current = false), 50);
          if (dx > 150 || (dx > 40 && info.velocity.x > 500)) return archive();
          if (dx > 50) return settle(REVEAL);
          if (dx < -50 || info.velocity.x < -500) return settle(-REVEAL);
          settle(0);
        }}
        className="relative bg-bg"
      >
        <button
          onClick={() => {
            if (dragged.current) return;
            if (x.get() !== 0) return settle(0);
            onOpen(a.id);
          }}
          className="group flex w-full items-start gap-4 rounded-2xl px-3 py-5 text-left transition-colors duration-200 hover:bg-mark"
        >
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
              {usesCoverArt(a) ? <FilePdf size={14} weight="fill" className="shrink-0" /> : <Favicon src={a.favicon} className="size-3.5 rounded-[3px]" />}
              <span className="truncate">{a.site}</span>
              {playing ? <Bars /> : null}
            </p>
            <motion.h2 layoutId={`title-${a.id}`} className="title-serif mt-1.5 line-clamp-3 text-[21px] leading-[1.22]">
              {a.title}
            </motion.h2>
            <p className="mt-2 flex items-center gap-2 text-[12px] tabular-nums text-ink-3">
              <span>
                {a.video ? "Video" : a.chapters ? `Book · ${bookLength(a)}` : a.audio ? `${a.minutes} min episode` : a.domain === "gutenberg.org" ? `Book · ${bookLength(a)}` : `${a.minutes} min`} · {dateFmt.format(new Date(a.savedAt))}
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
          {usesCoverArt(a) ? (
            <motion.div layoutId={`image-${a.id}`} className="mt-1 size-[76px] shrink-0 overflow-hidden rounded-xl">
              <CoverArt seed={a.id} />
            </motion.div>
          ) : a.image ? (
            <motion.div
              layoutId={`image-${a.id}`}
              // A book's cover stands upright; everything else is a square.
              className={`img-frame relative mt-1 shrink-0 overflow-hidden bg-sunk ${a.domain === "gutenberg.org" || a.chapters ? "h-[76px] w-[51px] rounded-[3px]" : "size-[76px] rounded-xl"}`}
            >
              <Img layout src={a.image} alt="" draggable={false} width={76} height={76} className="size-full object-cover" />
              {a.video || a.audio ? (
                <span className="absolute inset-0 grid place-items-center">
                  <span className="grid size-7 place-items-center rounded-full bg-black/55 text-white">
                    <Play size={12} weight="fill" className="ml-px" />
                  </span>
                </span>
              ) : null}
            </motion.div>
          ) : null}
        </button>
      </motion.div>
    </div>
  );
});

// Soft ease-out curves: quick to start moving, long and gentle to settle.
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_OUT: [number, number, number, number] = [0.4, 0, 0.2, 1];

/** Moving between tabs, or into and out of a feed: a short slide toward the side you're going. */
const TAB_MOTION: Variants = {
  enter: (d: number) => ({ opacity: 0, x: d * 18 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.3, ease: EASE } },
  leave: (d: number) => ({ opacity: 0, x: d * -12, transition: { duration: 0.3, ease: EASE_OUT } }),
};

const looksLikeAddress = (v: string) => /^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(v.trim());

type FoundFeed = { url: string; title: string; website?: string; description?: string; subscribers: number };

/** Feeds matching what's typed, each with a button to follow it. */
function FeedSearch({
  query,
  following,
  onFollow,
}: {
  query: string;
  following: Feed[];
  onFollow: (url: string) => Promise<void>;
}) {
  const [results, setResults] = useState<FoundFeed[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return setResults(null);
    let gone = false;
    const t = setTimeout(() => {
      fetch(`/api/feeds/search?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((j: { results?: FoundFeed[]; error?: string }) => {
          if (gone) return;
          setResults(j.results ?? []);
          setError(j.error ?? "");
        })
        .catch(() => !gone && setError("Search isn’t available just now."));
    }, 350);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [query]);

  if (!query.trim() || query.trim().length < 2) return null;
  const followed = new Set(following.map((f) => f.url));
  const count = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k followers` : `${n} followers`);
  const host = (u?: string) => {
    try {
      return u ? new URL(u).hostname.replace(/^www\./, "") : "";
    } catch {
      return "";
    }
  };

  return (
    <ul className="mt-3 pb-4">
      {results === null ? (
        <li className="py-4 text-[14px] text-ink-3">Searching…</li>
      ) : !results.length ? (
        <li className="py-4 text-[14px] text-ink-3">{error || "No feeds found. Try a site’s address."}</li>
      ) : (
        results.map((r) => {
          const on = followed.has(r.url) || done.has(r.url);
          return (
            <li key={r.url} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
              <div className="size-10 shrink-0 overflow-hidden rounded-lg">
                <CoverArt seed={r.url} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{r.title}</p>
                <p className="truncate text-[12px] text-ink-3">
                  {[host(r.website), r.subscribers ? count(r.subscribers) : ""].filter(Boolean).join(" · ")}
                </p>
                {r.description ? <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-3">{r.description}</p> : null}
              </div>
              <button
                disabled={on || busy === r.url}
                onClick={async () => {
                  setBusy(r.url);
                  try {
                    await onFollow(r.url);
                    setDone((d) => new Set(d).add(r.url));
                  } catch (err) {
                    setError(plainError(err instanceof Error ? err.message : undefined, "Couldn’t add that feed."));
                  } finally {
                    setBusy(null);
                  }
                }}
                className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] ${
                  on ? "text-ink-3" : "bg-pill text-pill-ink active:scale-95"
                }`}
              >
                {on ? (
                  <>
                    <Check size={14} weight="bold" /> Following
                  </>
                ) : busy === r.url ? (
                  "Adding…"
                ) : (
                  <>
                    <Plus size={14} weight="bold" /> Follow
                  </>
                )}
              </button>
            </li>
          );
        })
      )}
    </ul>
  );
}

const feedCache: { items: FeedItem[] | null; errors: string[]; only: string | null; at: number } = { items: null, errors: [], only: null, at: 0 };

/**
 * A feed in the list. Tap to open it; press and hold, then drag, to move it. No handle: the hold
 * is the handle, and until it's held a swipe scrolls the page as usual.
 */
function FeedRow({ url, onOpen, onDrop, children }: { url: string; onOpen: () => void; onDrop: () => void; children: React.ReactNode }) {
  const controls = useDragControls();
  const el = useRef<HTMLLIElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const from = useRef({ x: 0, y: 0 });
  const lifted = useRef(false);
  const moved = useRef(false);
  const [up, setUp] = useState(false);

  // Once a feed is lifted the page mustn't scroll under it (iPhone needs this on touchmove).
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const stop = (e: TouchEvent) => lifted.current && e.preventDefault();
    node.addEventListener("touchmove", stop, { passive: false });
    return () => node.removeEventListener("touchmove", stop);
  }, []);

  const release = () => {
    clearTimeout(hold.current);
    if (lifted.current) {
      lifted.current = false;
      setUp(false);
    }
  };

  return (
    <Reorder.Item
      as="li"
      ref={el}
      value={url}
      dragListener={false}
      dragControls={controls}
      onDragEnd={() => {
        release();
        onDrop();
      }}
      animate={{ scale: up ? 1.03 : 1, boxShadow: up ? "0 12px 32px rgb(0 0 0 / 0.22)" : "0 0 0 rgb(0 0 0 / 0)" }}
      transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
      style={{ position: "relative", zIndex: up ? 10 : 0 }}
      className={`group/row -mx-3 rounded-2xl px-3 ${up ? "bg-surface" : ""}`}
    >
      {/* The line between feeds, hidden above the first and around a lifted one. */}
      <span className={`pointer-events-none absolute inset-x-3 top-0 h-px bg-line group-first/row:hidden ${up ? "opacity-0" : ""}`} />
      <button
        onPointerDown={(e) => {
          from.current = { x: e.clientX, y: e.clientY };
          moved.current = false;
          const ev = e.nativeEvent;
          clearTimeout(hold.current);
          hold.current = setTimeout(() => {
            lifted.current = true;
            moved.current = true; // a hold isn't a tap
            setUp(true);
            controls.start(ev);
          }, 380);
        }}
        onPointerMove={(e) => {
          if (!lifted.current && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 8) clearTimeout(hold.current);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (moved.current) return void (moved.current = false);
          onOpen();
        }}
        className={`-mx-3 flex w-[calc(100%+24px)] select-none items-center gap-3.5 rounded-2xl px-3 py-4 text-left transition-colors duration-200 [-webkit-touch-callout:none] ${up ? "" : "hover:bg-mark"}`}
      >
        {children}
      </button>
    </Reorder.Item>
  );
}

function Feeds({
  feeds,
  onFeeds,
  articles,
  onSave,
  onOpen,
  onPreview,
  adding,
  onAdding: setAdding,
  sort,
  onSort,
  demo = false,
}: {
  feeds: Feed[];
  onFeeds: (f: Feed[]) => void;
  articles: ArticleMeta[];
  onSave: (url: string, opts?: { openAfter?: boolean; feed?: string; extra?: Record<string, string>; speak?: boolean }) => Promise<boolean>;
  onOpen: (id: string) => void;
  onPreview: (item: { url: string; title: string; site?: string; image?: string; feed?: string }) => void;
  adding: boolean;
  onAdding: (open: boolean) => void;
  sort: FeedSort;
  onSort: (sort: FeedSort) => void;
  demo?: boolean;
}) {
  // Last list shown, kept between visits so the tab opens at once while it refreshes.
  const [items, setItems] = useState<FeedItem[] | null>(feedCache.items);
  const [only, setOnly] = useState<string | null>(feedCache.only);
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => setConfirmRemove(false), [only]);
  // New posts: published since you last opened that feed (or since you followed it).
  const seenKey = (url: string) => `reader:feed-seen:${url}`;
  const seenAt = (f: { url: string; addedAt: string }) => {
    try {
      return Number(localStorage.getItem(seenKey(f.url))) || Date.parse(f.addedAt) || 0;
    } catch {
      return 0;
    }
  };
  const isNew = (it: FeedItem, since: number) => Boolean(it.published && Date.parse(it.published) > since);
  // Opening a feed marks its posts seen, from next time; this visit still shows which were new.
  const [openedSeen, setOpenedSeen] = useState(0);
  useEffect(() => {
    const f = feeds.find((x) => x.url === only);
    if (!f) return;
    setOpenedSeen(seenAt(f));
    try {
      localStorage.setItem(seenKey(f.url), String(Date.now()));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only]);
  useEffect(() => {
    feedCache.only = only;
  }, [only]);
  const feedsRef = useRef(feeds);
  feedsRef.current = feeds;
  const [errors, setErrors] = useState<string[]>(feedCache.errors);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [watching, setWatching] = useState<FeedItem | null>(null);

  const latest = (list: FeedItem[]) => {
    const time = (x?: string) => (x && !Number.isNaN(Date.parse(x)) ? Date.parse(x) : 0);
    const seen = new Set<string>();
    return list
      .filter((it) => !seen.has(it.url) && seen.add(it.url))
      .sort((a, b) => time(b.published) - time(a.published))
      .slice(0, 150);
  };

  const load = () =>
    fetch(demo ? "/api/demo/feeds" : "/api/feeds", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { items: FeedItem[]; errors: string[]; feeds: Feed[] }) => {
        // The server's copy of your feed list can lag a moment behind a feed just added; keep both.
        const known = new Set(d.feeds.map((f) => f.url));
        const merged = [...d.feeds, ...feedsRef.current.filter((f) => !known.has(f.url))];
        const items = latest([...d.items, ...(feedCache.items ?? []).filter((it) => !known.has(it.feed) && merged.some((f) => f.url === it.feed))]);
        feedCache.items = items;
        feedCache.errors = d.errors;
        feedCache.at = Date.now();
        setItems(items);
        setErrors(d.errors);
        onFeeds(merged);
      })
      .catch(() => setItems((cur) => cur ?? []));

  // Posts are fetched again when the tab opens, at most every five minutes (adding a feed brings its own).
  useEffect(() => {
    if (Date.now() - feedCache.at > 5 * 60_000 || !feedCache.items) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Follow a feed by address. Returns true when it worked. */
  const follow = async (url: string) => {
    if (demo) throw new Error("Adding feeds is off in the demo.");
    const res = await fetch("/api/feeds", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Couldn’t add that feed.");
    onFeeds(json.feeds);
    feedsRef.current = json.feeds;
    const items = latest([...(json.items ?? []), ...(feedCache.items ?? [])]);
    feedCache.items = items;
    setItems(items);
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!looksLikeAddress(value) || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await follow(value.trim().startsWith("http") ? value.trim() : `https://${value.trim()}`);
      setValue("");
      setAdding(false);
    } catch (err) {
      setMessage(plainError(err instanceof Error ? err.message : undefined, "Couldn’t add that feed."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (url: string) => {
    const json = demo
      ? { feeds: feedsRef.current.filter((f) => f.url !== url) }
      : await fetch(`/api/feeds?url=${encodeURIComponent(url)}`, { method: "DELETE" })
          .then((r) => r.json())
          .catch(() => null);
    if (json?.feeds) {
      onFeeds(json.feeds);
      feedsRef.current = json.feeds;
      feedCache.items = feedCache.items?.filter((i) => i.feed !== url) ?? null;
      setItems((list) => list?.filter((i) => i.feed !== url) ?? null);
    }
  };

  const savedByUrl = new Map(articles.map((a) => [sameUrl(a.url), a.id]));
  const time = (s?: string) => (s && !Number.isNaN(Date.parse(s)) ? dateFmt.format(new Date(s)) : "");

  const save = async (it: FeedItem, openAfter: boolean) => {
    // Tapping a post opens it to read first; + Add keeps it.
    if (openAfter) return onPreview({ url: it.url, title: it.title, site: it.feedTitle, image: it.image, feed: it.audio ? it.feed : undefined });
    const savedId = savedByUrl.get(sameUrl(it.url));
    if (savedId) return openAfter ? onOpen(savedId) : undefined;
    setSavingUrl(it.url);
    // A podcast episode is looked up in its feed, which has its audio.
    await onSave(it.url, { openAfter, feed: it.audio ? it.feed : undefined });
    setSavingUrl(null);
  };

  const feed = feeds.find((f) => f.url === only);
  // Into a feed slides in from the right; back to the list from the left.
  const wasOpen = useRef(Boolean(only));
  const from = feed ? (wasOpen.current ? 0 : 1) : wasOpen.current ? -1 : 0;
  useEffect(() => {
    wasOpen.current = Boolean(feed);
  });
  const slideIn = {
    initial: from ? { opacity: 0, x: from * 18 } : false,
    animate: { opacity: 1, x: 0, transition: { duration: 0.3, ease: EASE } },
  } as const;
  const colours = coverPairs(feeds.map((f) => f.url));

  // The list in the chosen order. While dragging, the order being dragged.
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const newest = (url: string) => {
    const p = (items ?? []).find((it) => it.feed === url)?.published;
    return p && !Number.isNaN(Date.parse(p)) ? Date.parse(p) : 0;
  };
  const sorted =
    sort === "az"
      ? [...feeds].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
      : sort === "latest"
        ? [...feeds].sort((a, b) => newest(b.url) - newest(a.url))
        : feeds;
  const shown = dragOrder ? dragOrder.map((u) => feeds.find((f) => f.url === u)).filter((f): f is Feed => Boolean(f)) : sorted;
  const dragOrderRef = useRef(dragOrder);
  dragOrderRef.current = dragOrder;
  /** A feed dropped in a new place: that order is kept, here and on the server, and the list goes to your order. */
  const commitOrder = () => {
    const order = dragOrderRef.current;
    setDragOrder(null);
    if (!order) return;
    const next = order.map((u) => feeds.find((f) => f.url === u)).filter((f): f is Feed => Boolean(f));
    if (sort !== "manual") onSort("manual");
    if (order.join("\n") === feeds.map((f) => f.url).join("\n")) return;
    onFeeds(next);
    feedsRef.current = next;
    if (!demo)
      fetch("/api/feeds", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ order }) }).catch(() => {});
  };

  // One feed, opened: its posts, each one tap from your queue.
  if (feed) {
    const posts = (items ?? []).filter((it) => it.feed === feed.url);
    return (
      <motion.div key={feed.url} {...slideIn} className="mt-1">
        <button
          onClick={() => setOnly(null)}
          className="-ml-1.5 flex items-center gap-0.5 rounded-full py-2 pl-1 pr-3 text-[15px] text-ink-2 transition-colors hover:text-ink"
        >
          <CaretLeft size={18} />
          Feeds
        </button>
        <div className="mt-2">
          <h2 className="title-serif text-[26px] leading-[1.15]">{feed.title}</h2>
          {feed.site ? <p className="mt-0.5 text-[13px] text-ink-3">{feed.site}</p> : null}
        </div>
        <ul className="mt-4">
          {items === null
            ? [0, 1, 2].map((k) => (
                <li key={k} className="py-5">
                  <div className="h-3 w-24 animate-pulse rounded-full bg-sunk" />
                  <div className="mt-3 h-[18px] w-3/4 animate-pulse rounded-full bg-sunk" />
                </li>
              ))
            : posts.map((it) => {
                const saved = savedByUrl.has(sameUrl(it.url));
                return (
                  <li key={it.url} className="border-t border-line first:border-t-0">
                    <div className="-mx-3 flex items-start gap-3 rounded-2xl px-3 py-4 transition-colors duration-200 hover:bg-mark">
                      <div className="min-w-0 flex-1">
                        <button onClick={() => (it.video || it.audio ? setWatching(it) : save(it, true))} className="block w-full text-left">
                          {time(it.published) || it.duration ? (
                            <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                              {openedSeen && isNew(it, openedSeen) ? <span aria-label="New" className="size-1.5 shrink-0 rounded-full bg-ink" /> : null}
                              {[time(it.published), it.duration ? `${Math.max(1, Math.round(it.duration / 60))} min` : ""].filter(Boolean).join(" · ")}
                            </p>
                          ) : null}
                          <h3 className="title-serif mt-1 text-[19px] leading-[1.25]">{it.title}</h3>
                          {it.summary ? (
                            <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-ink-3">{it.summary}</p>
                          ) : null}
                        </button>
                        {/* Add to the queue without opening it. */}
                        <AddButton saved={saved} saving={savingUrl === it.url} onAdd={() => save(it, false)} className="mt-2.5" />
                      </div>
                      <button
                        onClick={() => (it.video || it.audio ? setWatching(it) : save(it, true))}
                        tabIndex={-1}
                        aria-hidden
                        className="shrink-0"
                      >
                        <FeedThumb url={it.url} image={it.image} video={Boolean(it.video || it.audio)} />
                      </button>
                    </div>
                  </li>
                );
              })}
        </ul>
        {items && !posts.length ? (
          <p className="mt-4 text-[15px] leading-relaxed text-ink-3">
            {errors.includes(feed.title) ? "This feed couldn’t be loaded just now." : "No posts in this feed."}
          </p>
        ) : null}
        <VideoSheet
          item={watching}
          onClose={() => setWatching(null)}
          saved={Boolean(watching && savedByUrl.has(sameUrl(watching.url)))}
          saving={Boolean(watching && savingUrl === watching.url)}
          onAdd={(it) => save(it, false)}
        />
        <button
          onClick={() => {
            // Tap twice: the first asks.
            if (!confirmRemove) return setConfirmRemove(true);
            setOnly(null);
            remove(feed.url);
          }}
          onBlur={() => setConfirmRemove(false)}
          className={`mt-10 text-[13px] underline decoration-ink/20 underline-offset-4 hover:text-ink-2 ${confirmRemove ? "text-ink" : "text-ink-3"}`}
        >
          {confirmRemove ? "Tap again to remove" : "Remove this feed"}
        </button>
      </motion.div>
    );
  }

  // Your feeds, each one a way in. Press and hold one to drag it into place.
  return (
    <motion.div key="feed-list" {...slideIn} className="mt-4">
      <Reorder.Group as="ul" axis="y" values={shown.map((f) => f.url)} onReorder={setDragOrder}>
        {shown.map((f) => {
          const posts = (items ?? []).filter((it) => it.feed === f.url);
          const latest = posts[0];
          const fresh = posts.filter((it) => isNew(it, seenAt(f))).length;
          return (
            <FeedRow key={f.url} url={f.url} onOpen={() => setOnly(f.url)} onDrop={commitOrder}>
              <div className="size-[52px] shrink-0 overflow-hidden rounded-xl">
                <CoverArt pair={colours.get(f.url)} seed={f.url} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="title-serif text-[19px] leading-[1.2]">{f.title}</h3>
                <p className="mt-1 truncate text-[12px] text-ink-3">
                  {items === null
                    ? "Loading…"
                    : errors.includes(f.title)
                      ? "Couldn’t load just now"
                      : latest
                        ? `${time(latest.published) || "Latest"} · ${latest.title}`
                        : "No posts"}
                </p>
              </div>
              {fresh ? <span className="shrink-0 text-[12px] tabular-nums text-ink-2">{fresh} new</span> : null}
              <CaretRight size={16} className="shrink-0 text-ink-3" />
            </FeedRow>
          );
        })}
      </Reorder.Group>

      {!feeds.length ? (
        <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-ink-3">
          No feeds yet. Tap + to follow a blog or news site.
        </p>
      ) : null}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a feed">
        <form onSubmit={add} className="mt-2">
          <div className="flex items-center gap-2 rounded-full bg-sunk p-1.5 pl-5">
            <MagnifyingGlass size={16} className="shrink-0 text-ink-3" />
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              placeholder={demo ? "Adding feeds is off in the demo" : "Search, or paste an address"}
              disabled={demo}
              className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-ink-3 sm:text-[15px]"
            />
            {looksLikeAddress(value) ? (
              <button
                type="submit"
                disabled={busy}
                className="h-10 shrink-0 rounded-full bg-pill px-4 text-[14px] font-medium text-pill-ink disabled:opacity-50"
              >
                {busy ? "Adding…" : "Add"}
              </button>
            ) : null}
          </div>
          <p className="mt-3 px-1 text-[13px] leading-snug text-ink-3">
            {message ||
              (looksLikeAddress(value)
                ? "Reader finds the feed on that site."
                : "Search by name or topic, or paste a site’s address.")}
          </p>
        </form>
        <FeedSearch query={looksLikeAddress(value) ? "" : value} following={feeds} onFollow={follow} />
      </Sheet>
    </motion.div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/\.pdf$/i, "");
  }
}

export function Bars({ className = "" }: { className?: string }) {
  return (
    <span className={`ml-1 inline-flex h-2.5 items-end gap-[2px] ${className}`} aria-label="Playing">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-[2px] rounded-full bg-current"
          style={{ height: "100%", originY: 1 }}
          animate={{ scaleY: [0.3, 1, 0.45, 0.8, 0.3] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

export default Library;

/** Everything you've highlighted, newest first, with the lot to download as Markdown. */
function HighlightList({
  articles,
  states,
  onOpen,
  demo,
}: {
  articles: ArticleMeta[];
  states: Record<string, ArticleState>;
  onOpen: (id: string) => void;
  demo: boolean;
}) {
  const marked = articles
    .filter((a) => states[a.id]?.highlights?.length)
    .sort((a, b) => (states[b.id]?.updatedAt ?? "").localeCompare(states[a.id]?.updatedAt ?? ""));
  if (!marked.length) return null;
  return (
    <section aria-label="Highlights" className="mt-10">
      <div className="flex items-center justify-between">
        <h2 className="title-serif text-[23px] leading-tight">Highlights</h2>
        {demo ? null : (
          <a
            href="/api/highlights"
            download
            className="flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[14px] text-ink-2 ring-1 ring-line transition-colors hover:text-ink"
          >
            <DownloadSimple size={16} /> Export
          </a>
        )}
      </div>
      <ul className="mt-3">
        {marked.map((a) => {
          const n = states[a.id]?.highlights?.length ?? 0;
          return (
            <li key={a.id} className="border-t border-line first:border-t-0">
              <button onClick={() => onOpen(a.id)} className="flex w-full items-baseline justify-between gap-4 py-3 text-left">
                <span className="min-w-0 truncate text-[15px] text-ink">{a.title}</span>
                <span className="shrink-0 text-[13px] tabular-nums text-ink-3">
                  {n} {n === 1 ? "highlight" : "highlights"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
