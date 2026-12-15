"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowClockwise, Check, CircleNotch, EyeSlash, Plus, Shuffle } from "@phosphor-icons/react";
import type { ArticleMeta, DiscoverPick } from "@/lib/types";
import { sameUrl } from "@/lib/urls";
import FeedThumb from "./FeedThumb";

type Data = { builtAt: string; picks: DiscoverPick[]; basedOn: number };

const dayFmt = new Intl.DateTimeFormat("en-IE", { weekday: "long", day: "numeric", month: "short" });
const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short" });
let cache: Data | null = null; // kept while the app is open, so coming back to the tab is instant

/**
 * Articles you haven't saved, closest to what you read first. Picked again on Monday and Friday
 * mornings, or when you pull down at the top. Tap one to read it; + Add keeps it for later.
 */
export default function Discover({
  articles,
  onSave,
  onOpen,
}: {
  articles: ArticleMeta[];
  onSave: (url: string, opts?: { openAfter?: boolean }) => Promise<boolean>;
  onOpen: (id: string) => void;
}) {
  const [data, setData] = useState<Data | null>(cache);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [badImage, setBadImage] = useState(false);
  const saved = new Map(articles.map((a) => [sameUrl(a.url), a.id]));

  const take = (d: Data) => {
    cache = d;
    setData(d);
    setError("");
  };
  useEffect(() => {
    fetch("/api/discover", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(take)
      .catch(() => !cache && setError("Couldn’t load picks just now."));
  }, []);

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const r = await fetch("/api/discover", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      if (r.ok) take(await r.json());
      else setError("Couldn’t pick again just now.");
    } catch {
      setError("Couldn’t pick again just now.");
    } finally {
      setRefreshing(false);
    }
  };
  const pull = usePullToRefresh(refresh, refreshing);

  const open = async (p: DiscoverPick, openAfter: boolean) => {
    const id = saved.get(sameUrl(p.url));
    if (id) return openAfter ? onOpen(id) : undefined;
    setSavingUrl(p.url);
    await onSave(p.url, { openAfter });
    setSavingUrl(null);
  };
  const hide = (p: DiscoverPick) => {
    setHidden((h) => new Set(h).add(p.url));
    fetch("/api/discover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hide: p.url }) }).catch(() => {});
  };

  const picks = (data?.picks ?? []).filter((p) => !hidden.has(p.url));
  const [lead, ...rest] = picks;

  return (
    <div className="mt-1">
      {/* Pull to refresh. */}
      <div className="flex justify-center overflow-hidden" style={{ height: refreshing ? 36 : pull }}>
        <span
          className="mt-2 grid size-7 place-items-center text-ink-3"
          style={{ opacity: refreshing ? 1 : Math.min(1, pull / 70), transform: refreshing ? undefined : `rotate(${pull * 3}deg)` }}
        >
          {refreshing ? <CircleNotch size={18} className="animate-spin" /> : <ArrowClockwise size={18} />}
        </span>
      </div>

      <p className="text-[13px] leading-snug text-ink-3">
        {data
          ? `Picked for what you read${data.builtAt ? ` · ${dayFmt.format(new Date(data.builtAt))}` : ""}. Pull down to pick again.`
          : error || "Picking articles for you…"}
      </p>

      {!data && !error ? (
        <div className="mt-6">
          <div className="aspect-[16/10] animate-pulse rounded-2xl bg-sunk" />
          <div className="mt-4 h-5 w-3/4 animate-pulse rounded-full bg-sunk" />
          <div className="mt-2 h-5 w-1/2 animate-pulse rounded-full bg-sunk" />
        </div>
      ) : null}

      {lead ? (
        <article className="mt-6">
          <button onClick={() => open(lead, true)} className="block w-full text-left">
            {lead.image && !badImage ? (
              <div className="aspect-[16/10] overflow-hidden rounded-2xl bg-sunk">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={lead.image} alt="" onError={() => setBadImage(true)} className="size-full object-cover" />
              </div>
            ) : null}
            <Meta p={lead} className="mt-4" />
            <h2 className="title-serif mt-1.5 text-[26px] leading-[1.18]">{lead.title}</h2>
            {lead.summary ? <p className="mt-2 line-clamp-3 text-[14.5px] leading-snug text-ink-2">{lead.summary}</p> : null}
            <Because p={lead} />
          </button>
          <Actions p={lead} saved={saved.has(sameUrl(lead.url))} saving={savingUrl === lead.url} onAdd={() => open(lead, false)} onHide={() => hide(lead)} />
        </article>
      ) : null}

      <ul className="mt-6">
        <AnimatePresence initial={false}>
          {rest.map((p) => (
            <motion.li
              key={p.url}
              layout
              exit={{ opacity: 0, height: 0, transition: { duration: 0.25 } }}
              className="border-t border-line"
            >
              <div className="-mx-3 flex items-start gap-3 rounded-2xl px-3 py-4">
                <div className="min-w-0 flex-1">
                  <button onClick={() => open(p, true)} className="block w-full text-left">
                    <Meta p={p} />
                    <h3 className="title-serif mt-1 text-[19px] leading-[1.25]">{p.title}</h3>
                    {p.summary ? <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-ink-3">{p.summary}</p> : null}
                    <Because p={p} />
                  </button>
                  <Actions p={p} saved={saved.has(sameUrl(p.url))} saving={savingUrl === p.url} onAdd={() => open(p, false)} onHide={() => hide(p)} />
                </div>
                <button onClick={() => open(p, true)} tabIndex={-1} aria-hidden className="shrink-0">
                  <FeedThumb url={p.url} image={p.image} />
                </button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      {data && !picks.length ? (
        <p className="mt-6 text-[15px] leading-relaxed text-ink-3">Nothing new to suggest. Pull down to look again.</p>
      ) : null}
      {data ? (
        <p className="mt-8 text-[12.5px] leading-snug text-ink-3">
          Based on the {data.basedOn} {data.basedOn === 1 ? "article" : "articles"} you’ve saved, counting most what you finished and
          highlighted. Picked again every Monday and Friday morning. The eye hides one that isn’t for you.
        </p>
      ) : null}
    </div>
  );
}

/** Which of your articles it's most like, so you can see what's driving it. */
function Because({ p }: { p: DiscoverPick }) {
  if (!p.because || p.wildcard) return null;
  return <p className="mt-1.5 line-clamp-1 text-[12px] text-ink-3">Like “{p.because}”</p>;
}

function Meta({ p, className = "" }: { p: DiscoverPick; className?: string }) {
  const when = p.published && !Number.isNaN(Date.parse(p.published)) ? dateFmt.format(new Date(p.published)) : "";
  return (
    <p className={`flex items-center gap-1.5 text-[12px] text-ink-3 ${className}`}>
      {p.wildcard ? (
        <span className="flex items-center gap-1 text-ink-2">
          <Shuffle size={12} weight="bold" /> Something different
        </span>
      ) : (
        <span className="font-medium tabular-nums text-ink-2">{p.match}% match</span>
      )}
      <span className="truncate">
        · {p.site}
        {when ? ` · ${when}` : ""}
      </span>
    </p>
  );
}

function Actions({ p, saved, saving, onAdd, onHide }: { p: DiscoverPick; saved: boolean; saving: boolean; onAdd: () => void; onHide: () => void }) {
  return (
    <div className="mt-2.5 flex items-center gap-2">
      <button
        onClick={onAdd}
        disabled={saved || saving}
        aria-label={saved ? "In your queue" : "Add to queue"}
        className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] transition-colors ${
          saved ? "pl-0 text-ink-3" : "text-ink-2 ring-1 ring-line hover:text-ink active:scale-95"
        }`}
      >
        {saved ? (
          <>
            <Check size={12} weight="bold" /> In queue
          </>
        ) : saving ? (
          "Adding…"
        ) : (
          <>
            <Plus size={12} weight="bold" /> Add
          </>
        )}
      </button>
      {saved ? null : (
        <button onClick={onHide} aria-label="Not for me" title="Not for me" className="grid size-7 place-items-center rounded-full text-ink-3 hover:text-ink-2 active:scale-95">
          <EyeSlash size={14} />
        </button>
      )}
    </div>
  );
}

/** Pull down at the very top of the page to refresh. Returns how far it's pulled, in pixels. */
function usePullToRefresh(onRefresh: () => void, busy: boolean) {
  const [pull, setPull] = useState(0);
  const start = useRef<number | null>(null);
  const pulled = useRef(0);
  useEffect(() => {
    const down = (e: TouchEvent) => {
      start.current = window.scrollY <= 0 && !busy ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      const d = e.touches[0].clientY - start.current;
      if (d <= 0 || window.scrollY > 0) {
        pulled.current = 0;
        return setPull(0);
      }
      pulled.current = Math.min(110, d * 0.5);
      setPull(pulled.current);
    };
    const up = () => {
      if (start.current !== null && pulled.current >= 64) onRefresh();
      start.current = null;
      pulled.current = 0;
      setPull(0);
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", up);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", up);
    };
  }, [onRefresh, busy]);
  return pull;
}
