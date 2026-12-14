"use client";

import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArchiveRestore,
  ArrowDownToLine,
  ArrowUpRight,
  CircleCheck,
  ChevronLeft,
  Gauge,
  Highlighter,
  Trash2,
} from "lucide-react";
import Favicon from "./Favicon";
import Sheet from "./Sheet";
import SpeedReader from "./SpeedReader";
import type { Article, ArticleMeta, ArticleState, Block, Highlight } from "@/lib/types";
import type { Player } from "@/lib/usePlayer";
import { tokenize } from "@/lib/words";
import { highlightsMarkdown } from "@/lib/highlights";

type Props = {
  meta: ArticleMeta | null;
  article: Article | null;
  articleState?: ArticleState;
  player: Player;
  onBack: () => void;
  onDelete: (id: string) => void;
  onArchive: (id: string) => void;
  onHighlights: (id: string, list: Highlight[]) => void;
  download: { done: number; total: number } | null;
  downloaded: boolean;
  onDownload: (a: Article) => void;
  demo?: boolean;
};

type Range = { start: number; end: number; id: string; note?: string };

const newId = () => Math.random().toString(36).slice(2, 10);

const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "long", year: "numeric" });

const Reader = forwardRef<HTMLDivElement, Props>(function Reader(
  {
    meta,
    article,
    articleState,
    player,
    onBack,
    onDelete,
    onArchive,
    onHighlights,
    download,
    downloaded,
    onDownload,
    demo = false,
  },
  ref,
) {
  const info = article ?? meta;
  const [confirm, setConfirm] = useState(false);
  const lastScroll = useRef(0);
  const blockRefs = useRef<(HTMLElement | null)[]>([]);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [selection, setSelection] = useState<{ x: number; y: number } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [speed, setSpeed] = useState<number | null>(null);

  const openSpeed = () => {
    if (active >= 0) return setSpeed(active);
    // Start from the first paragraph on screen.
    const i = blockRefs.current.findIndex((el) => el && el.getBoundingClientRect().bottom > 80);
    setSpeed(Math.max(0, i));
  };
  const highlights = articleState?.highlights ?? [];
  const archived = Boolean(articleState?.archived);

  // Show a "Highlight" button under any text you select in the article.
  useEffect(() => {
    const onChange = () => {
      const sel = window.getSelection();
      const body = bodyRef.current;
      if (!sel || sel.isCollapsed || !sel.rangeCount || !body) return setSelection(null);
      const range = sel.getRangeAt(0);
      if (!body.contains(range.commonAncestorContainer)) return setSelection(null);
      const rect = range.getBoundingClientRect();
      setSelection({ x: rect.left + rect.width / 2, y: rect.bottom });
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, []);

  const saveSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !article) return;
    const range = sel.getRangeAt(0);
    const added: Highlight[] = [];
    article.blocks.forEach((b, i) => {
      const el = blockRefs.current[i];
      if (!el || b.type === "img" || b.type === "pre" || !range.intersectsNode(el)) return;
      const offset = (node: Node, off: number) => {
        const r = document.createRange();
        r.setStart(el, 0);
        r.setEnd(node, off);
        return r.toString().length;
      };
      let start = el.contains(range.startContainer) ? offset(range.startContainer, range.startOffset) : 0;
      let end = el.contains(range.endContainer) ? offset(range.endContainer, range.endOffset) : b.text.length;
      // Snap to whole words.
      while (start > 0 && /\S/.test(b.text[start - 1])) start--;
      while (end < b.text.length && /\S/.test(b.text[end])) end++;
      const text = b.text.slice(start, end).trim();
      if (text) added.push({ id: newId(), block: i, start, end, text, createdAt: new Date().toISOString() });
    });
    sel.removeAllRanges();
    setSelection(null);
    if (added.length) onHighlights(article.id, [...highlights, ...added]);
  }, [article, highlights, onHighlights]);

  const updateHighlight = (id: string, patch: Partial<Highlight> | null) => {
    if (!info) return;
    const next = patch === null ? highlights.filter((h) => h.id !== id) : highlights.map((h) => (h.id === id ? { ...h, ...patch } : h));
    onHighlights(info.id, next);
  };

  const editingHighlight = highlights.find((h) => h.id === editing);

  const isLive = Boolean(article && player.article?.id === article.id && player.status !== "idle");
  const active = isLive ? player.index : -1;

  // Follow along unless you've scrolled in the last few seconds.
  useEffect(() => {
    const onScroll = () => (lastScroll.current = Date.now());
    window.addEventListener("wheel", onScroll, { passive: true });
    window.addEventListener("touchmove", onScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onScroll);
      window.removeEventListener("touchmove", onScroll);
    };
  }, []);

  useEffect(() => {
    if (active < 0 || Date.now() - lastScroll.current < 4000) return;
    const el = blockRefs.current[active];
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 90 || r.bottom > window.innerHeight - 160) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [active]);

  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  if (!info) return <div ref={ref} />;

  const byline = [
    info.author,
    info.published && !Number.isNaN(Date.parse(info.published))
      ? dateFmt.format(new Date(info.published))
      : null,
    `${info.minutes} min`,
  ].filter(Boolean);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.18 } }}
      className="pb-48"
    >
      <nav className="sticky top-0 z-20 bg-bg/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[720px] items-center justify-between px-3 sm:px-6">
          <button
            onClick={onBack}
            className="flex items-center gap-0.5 rounded-full py-2 pl-1.5 pr-3 text-[15px] text-ink-2 transition-colors hover:text-ink"
          >
            <ChevronLeft size={20} strokeWidth={1.6} />
            Library
          </button>
          <div className="flex items-center">
            {article && !demo ? (
              <button
                onClick={() => !download && !downloaded && onDownload(article)}
                aria-label={downloaded ? "Saved for offline" : "Save for offline"}
                className="flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-[12px] tabular-nums text-ink-2 transition-colors hover:bg-mark hover:text-ink"
              >
                {download ? (
                  `${download.done}/${download.total}`
                ) : downloaded ? (
                  <CircleCheck size={17} strokeWidth={1.6} />
                ) : (
                  <ArrowDownToLine size={17} strokeWidth={1.6} />
                )}
              </button>
            ) : null}
            {article ? (
              <button
                onClick={openSpeed}
                aria-label="Speed read"
                className="grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
              >
                <Gauge size={17} strokeWidth={1.6} />
              </button>
            ) : null}
            <button
              onClick={() => setListOpen(true)}
              aria-label="Highlights"
              className="relative grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
            >
              <Highlighter size={17} strokeWidth={1.6} />
              {highlights.length ? (
                <span className="absolute right-0.5 top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-pill px-1 text-[10px] font-medium text-pill-ink">
                  {highlights.length}
                </span>
              ) : null}
            </button>
            <button
              onClick={() => onArchive(info.id)}
              aria-label={archived ? "Move back to queue" : "Archive"}
              className="grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
            >
              {archived ? <ArchiveRestore size={17} strokeWidth={1.6} /> : <Archive size={17} strokeWidth={1.6} />}
            </button>
            {demo ? null : (
            <a
              href={info.url}
              target="_blank"
              rel="noreferrer"
              aria-label="Open original"
              className="grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-mark hover:text-ink"
            >
              <ArrowUpRight size={18} strokeWidth={1.6} />
            </a>
            )}
            <motion.button
              layout
              onClick={() => (confirm ? onDelete(info.id) : setConfirm(true))}
              aria-label="Delete"
              className={`flex h-10 items-center justify-center gap-2 rounded-full text-[14px] transition-colors ${
                confirm ? "bg-pill px-4 text-pill-ink" : "w-10 text-ink-2 hover:bg-mark hover:text-ink"
              }`}
            >
              <Trash2 size={16} strokeWidth={1.6} />
              {confirm ? <span>Delete</span> : null}
            </motion.button>
          </div>
        </div>
      </nav>

      <article className="mx-auto max-w-[680px] px-6 sm:px-8">
        <header className="pt-8">
          <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <Favicon src={info.favicon} className="size-4 rounded-[3px]" />
            {info.site}
          </p>
          <motion.h1
            layoutId={`title-${info.id}`}
            className="title-serif mt-3 text-[34px] leading-[1.1] sm:text-[44px]"
          >
            {info.title}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: { delay: 0.12 } }}
            className="mt-4 text-[14px] text-ink-2"
          >
            {byline.join(" · ")}
          </motion.p>
        </header>

        {info.image ? (
          <motion.div
            layoutId={`image-${info.id}`}
            className="mt-8 aspect-[16/10] overflow-hidden rounded-2xl bg-sunk"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={info.image} alt="" className="size-full object-cover" />
          </motion.div>
        ) : null}

        <motion.div
          ref={bodyRef}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0, transition: { delay: 0.18, duration: 0.6 } }}
          className="prose-serif mt-10 text-[19px] leading-[1.68] sm:text-[20px]"
        >
          {article ? (
            article.blocks.map((b, i) =>
              b.type === "img" && b.src === info.image ? null : (
                <BlockView
                  key={i}
                  block={b}
                  ref={(el) => {
                    blockRefs.current[i] = el;
                  }}
                  state={active < 0 ? "rest" : i === active ? "active" : "dim"}
                  word={i === active ? player.word : -1}
                  ranges={highlights
                    .filter((h) => h.block === i)
                    .map((h) => ({ start: h.start, end: h.end, id: h.id, note: h.note }))}
                  onHighlightTap={setEditing}
                  onTap={
                    b.type === "img"
                      ? undefined
                      : () => {
                          // A tap that ends a text selection shouldn't start playback.
                          if (!window.getSelection()?.isCollapsed) return;
                          player.listen(article, i);
                        }
                  }
                />
              ),
            )
          ) : (
            <Skeleton />
          )}
        </motion.div>
      </article>

      <AnimatePresence>
        {selection ? (
          <motion.button
            key="hl"
            initial={{ opacity: 0, y: -4, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={saveSelection}
            style={{ left: selection.x, top: Math.min(selection.y + 12, window.innerHeight - 140) }}
            className="fixed z-30 flex h-10 -translate-x-1/2 items-center gap-2 rounded-full bg-pill px-4 text-[14px] font-medium text-pill-ink shadow-float"
          >
            <Highlighter size={15} strokeWidth={1.8} />
            Highlight
          </motion.button>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {speed !== null && article ? (
          <SpeedReader
            key="speed"
            article={article}
            startBlock={speed}
            player={player}
            onClose={(block) => {
              setSpeed(null);
              lastScroll.current = 0;
              requestAnimationFrame(() => blockRefs.current[block]?.scrollIntoView({ block: "center" }));
            }}
          />
        ) : null}
      </AnimatePresence>

      <Sheet open={Boolean(editingHighlight)} onClose={() => setEditing(null)} title="Highlight">
        {editingHighlight ? (
          <NoteEditor
            key={editingHighlight.id}
            highlight={editingHighlight}
            onSave={(note) => updateHighlight(editingHighlight.id, { note: note || undefined })}
            onRemove={() => {
              updateHighlight(editingHighlight.id, null);
              setEditing(null);
            }}
          />
        ) : null}
      </Sheet>

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title="Highlights">
        {highlights.length ? (
          <>
            <ul className="mt-2 space-y-5">
              {[...highlights]
                .sort((a, b) => a.block - b.block || a.start - b.start)
                .map((h) => (
                  <li key={h.id}>
                    <button
                      onClick={() => {
                        setListOpen(false);
                        setTimeout(() => blockRefs.current[h.block]?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
                      }}
                      className="w-full text-left"
                    >
                      <p className="prose-serif border-l-2 border-[var(--hl-edge)] pl-3 text-[16px] leading-relaxed">{h.text}</p>
                      {h.note ? <p className="mt-1.5 pl-3.5 text-[14px] text-ink-2">{h.note}</p> : null}
                    </button>
                  </li>
                ))}
            </ul>
            <div className="mt-8 flex gap-2">
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(highlightsMarkdown(info, highlights));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
                className="h-11 flex-1 rounded-full bg-pill text-[14px] font-medium text-pill-ink"
              >
                {copied ? "Copied" : "Copy as Markdown"}
              </button>
              {demo ? null : (
                <a
                  href={`/api/highlights?id=${info.id}`}
                  download
                  className="grid h-11 flex-1 place-items-center rounded-full text-[14px] text-ink-2 ring-1 ring-line"
                >
                  Download .md
                </a>
              )}
            </div>
          </>
        ) : (
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
            Select any text in the article, then tap Highlight. Tap a highlight to add a note.
          </p>
        )}
      </Sheet>
    </motion.div>
  );
});

function NoteEditor({
  highlight,
  onSave,
  onRemove,
}: {
  highlight: Highlight;
  onSave: (note: string) => void;
  onRemove: () => void;
}) {
  const [note, setNote] = useState(highlight.note ?? "");
  return (
    <div className="mt-2">
      <p className="prose-serif border-l-2 border-[var(--hl-edge)] pl-3 text-[16px] leading-relaxed">{highlight.text}</p>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => onSave(note.trim())}
        placeholder="Add a note"
        rows={3}
        className="mt-4 w-full resize-none rounded-2xl bg-sunk px-4 py-3 text-[16px] leading-relaxed outline-none ring-line placeholder:text-ink-3 focus:ring-1 sm:text-[14px]"
      />
      <button onClick={onRemove} className="mt-3 text-[14px] text-ink-2 underline decoration-ink/20 underline-offset-4">
        Remove highlight
      </button>
    </div>
  );
}

type BlockProps = {
  block: Block;
  state: "rest" | "active" | "dim";
  word?: number;
  ranges?: Range[];
  onHighlightTap?: (id: string) => void;
  onTap?: () => void;
};

/** The paragraph's text, with highlights and the word being spoken marked. */
function Words({
  text,
  word,
  ranges,
  onHighlightTap,
}: {
  text: string;
  word: number;
  ranges: Range[];
  onHighlightTap?: (id: string) => void;
}) {
  if (word < 0 && !ranges.length) return <>{text}</>;
  const tokens = tokenize(text);
  const rangeAt = (start: number, len: number) => ranges.find((r) => start < r.end && start + len > r.start);
  return (
    <>
      {tokens.map((t, k) => {
        let r = rangeAt(t.start, t.text.length);
        if (t.word < 0) {
          // Join the gap between two highlighted words of the same highlight.
          const prev = tokens[k - 1];
          const next = tokens[k + 1];
          const a = prev && rangeAt(prev.start, prev.text.length);
          const b = next && rangeAt(next.start, next.text.length);
          r = a && b && a.id === b.id ? a : undefined;
          return r ? (
            <span key={k} className="bg-[var(--hl)]">
              {t.text}
            </span>
          ) : (
            t.text
          );
        }
        const spoken = t.word === word;
        return (
          <span
            key={k}
            onClick={
              r
                ? (e) => {
                    if (!window.getSelection()?.isCollapsed) return;
                    e.stopPropagation();
                    onHighlightTap?.(r!.id);
                  }
                : undefined
            }
            className={`transition-colors duration-150 ${r ? "cursor-pointer bg-[var(--hl)]" : ""} ${
              spoken ? "rounded-[5px] !bg-mark-word" : ""
            } ${r?.note ? "underline decoration-[var(--hl-edge)] decoration-2 underline-offset-[5px]" : ""}`}
          >
            {t.text}
          </span>
        );
      })}
    </>
  );
}

const BlockView = forwardRef<HTMLElement, BlockProps>(function BlockView(
  { block, state, word = -1, ranges = [], onHighlightTap, onTap },
  ref,
) {
  const content = (
    <Words text={block.text} word={state === "active" ? word : -1} ranges={ranges} onHighlightTap={onHighlightTap} />
  );
  const tone = state === "dim" ? "opacity-[0.42]" : "opacity-100";
  const common = `relative transition-[opacity,background-color] duration-500 ease-out-soft ${tone} ${
    onTap ? "cursor-pointer" : ""
  }`;
  const mark = state === "active" ? "before:opacity-100" : "before:opacity-0";
  const markClass = `before:pointer-events-none before:absolute before:-inset-x-4 before:-inset-y-1.5 before:rounded-xl before:bg-mark before:transition-opacity before:duration-500 ${mark}`;

  switch (block.type) {
    case "h":
      return (
        <h2
          ref={ref as React.Ref<HTMLHeadingElement>}
          onClick={onTap}
          className={`${common} ${markClass} title-serif mb-4 mt-12 text-[26px] leading-[1.2]`}
        >
          {content}
        </h2>
      );
    case "quote":
      return (
        <blockquote
          ref={ref as React.Ref<HTMLQuoteElement>}
          onClick={onTap}
          className={`${common} ${markClass} my-7 border-l border-ink/20 pl-5 italic text-ink-2`}
        >
          {content}
        </blockquote>
      );
    case "li":
      return (
        <p
          ref={ref as React.Ref<HTMLParagraphElement>}
          onClick={onTap}
          className={`${common} ${markClass} mb-3 pl-6 after:absolute after:left-1 after:top-[0.78em] after:size-[5px] after:rounded-full after:bg-ink-3`}
        >
          {content}
        </p>
      );
    case "pre":
      return (
        <pre
          ref={ref as React.Ref<HTMLPreElement>}
          onClick={onTap}
          className={`${common} my-6 overflow-x-auto rounded-xl bg-sunk p-4 font-mono text-[14px] leading-relaxed`}
        >
          {block.text}
        </pre>
      );
    case "img":
      return (
        <figure ref={ref as React.Ref<HTMLElement>} className={`${common} my-8`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={block.src} alt={block.alt ?? ""} loading="lazy" className="w-full rounded-xl bg-sunk" />
        </figure>
      );
    default:
      return (
        <p
          ref={ref as React.Ref<HTMLParagraphElement>}
          onClick={onTap}
          className={`${common} ${markClass} mb-6`}
        >
          {content}
        </p>
      );
  }
});

function Skeleton() {
  return (
    <div className="space-y-3">
      {[92, 100, 96, 60, 0, 100, 88, 94, 40].map((w, i) =>
        w ? (
          <div key={i} className="h-4 animate-pulse rounded-full bg-sunk" style={{ width: `${w}%` }} />
        ) : (
          <div key={i} className="h-4" />
        ),
      )}
    </div>
  );
}

export default Reader;
