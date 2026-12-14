"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, ChevronLeft, Trash2 } from "lucide-react";
import Favicon from "./Favicon";
import type { Article, ArticleMeta, Block } from "@/lib/types";
import type { Player } from "@/lib/usePlayer";
import { tokenize } from "@/lib/words";

type Props = {
  meta: ArticleMeta | null;
  article: Article | null;
  player: Player;
  onBack: () => void;
  onDelete: (id: string) => void;
  demo?: boolean;
};

const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "long", year: "numeric" });

const Reader = forwardRef<HTMLDivElement, Props>(function Reader(
  { meta, article, player, onBack, onDelete, demo = false },
  ref,
) {
  const info = article ?? meta;
  const [confirm, setConfirm] = useState(false);
  const lastScroll = useRef(0);
  const blockRefs = useRef<(HTMLElement | null)[]>([]);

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
          <div className="flex items-center gap-1">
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
                  onTap={b.type === "img" ? undefined : () => player.listen(article, i)}
                />
              ),
            )
          ) : (
            <Skeleton />
          )}
        </motion.div>
      </article>
    </motion.div>
  );
});

type BlockProps = {
  block: Block;
  state: "rest" | "active" | "dim";
  word?: number;
  onTap?: () => void;
};

/** The paragraph's text, with the word being spoken marked. */
function Words({ text, word }: { text: string; word: number }) {
  if (word < 0) return <>{text}</>;
  return (
    <>
      {tokenize(text).map((t, k) =>
        t.word < 0 ? (
          t.text
        ) : (
          <span
            key={k}
            className={`-mx-[2px] rounded-[5px] px-[2px] transition-colors duration-150 ${
              t.word === word ? "bg-mark-word" : "bg-transparent"
            }`}
          >
            {t.text}
          </span>
        ),
      )}
    </>
  );
}

const BlockView = forwardRef<HTMLElement, BlockProps>(function BlockView({ block, state, word = -1, onTap }, ref) {
  const content = state === "active" ? <Words text={block.text} word={word} /> : block.text;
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
