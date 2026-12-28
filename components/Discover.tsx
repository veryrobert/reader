"use client";

import { showToast } from "@/lib/toast";
import Img from "./Img";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ArrowClockwise, Check, CircleNotch, EyeSlash, Play, Plus, Shuffle } from "@phosphor-icons/react";
import type { ArticleMeta, DiscoverPick, FeedItem } from "@/lib/types";
import VideoSheet from "./VideoSheet";
import AddButton from "./AddButton";
import { sameUrl } from "@/lib/urls";
import FeedThumb, { useShareImage } from "./FeedThumb";
import CoverArt from "./CoverArt";
import { FIXED_ORDER, THEME_NAMES } from "@/lib/themes";

type Data = { builtAt: string; picks: DiscoverPick[]; basedOn: number };

const dayFmt = new Intl.DateTimeFormat("en-IE", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dateFmt = new Intl.DateTimeFormat("en-IE", { day: "numeric", month: "short" });
let cache: Data | null = null; // kept while the app is open, so coming back to the tab is instant
let fetchedAt = 0;

/**
 * Articles, videos and episodes you haven't saved, closest to what you read first, then the news,
 * Hacker News and history in sections of their own. Picked again every morning, or when you pull down
 * at the top. Tap an article to read it first, or a video or episode to play it; + Add keeps it.
 */
export default memo(function Discover({
  articles,
  onSave,
  onOpen,
  onPreview,
  demo = false,
}: {
  articles: ArticleMeta[];
  onSave: (url: string, opts?: { openAfter?: boolean; feed?: string; extra?: Record<string, string> }) => Promise<boolean>;
  onOpen: (id: string) => void;
  onPreview: (item: { url: string; title: string; site?: string; image?: string }) => void;
  demo?: boolean;
}) {
  const [data, setData] = useState<Data | null>(cache);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [badImage, setBadImage] = useState(false);
  const [watching, setWatching] = useState<FeedItem | null>(null);
  const saved = new Map(articles.map((a) => [sameUrl(a.url), a.id]));

  const take = useCallback((d: Data) => {
    cache = d;
    setData(d);
    setError("");
  }, []);
  useEffect(() => {
    if (cache && Date.now() - fetchedAt < 5 * 60_000) return;
    fetchedAt = Date.now();
    fetch(demo ? "/api/demo/discover" : "/api/discover", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(take)
      .catch(() => !cache && setError("Couldn’t load picks just now."));
  }, []);

  const busy = useRef(false);
  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    try {
      const r = demo
        ? await fetch("/api/demo/discover")
        : await fetch("/api/discover", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      if (r.ok) take(await r.json());
      else setError("Couldn’t pick again just now.");
    } catch {
      setError("Couldn’t pick again just now.");
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }, [demo, take]);
  const root = useRef<HTMLDivElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  usePullToRefresh(refresh, refreshing, root, spacer, icon);

  const open = async (p: DiscoverPick, openAfter: boolean) => {
    // Tapping a pick opens it to read first; + Add keeps it.
    // A video or episode plays in a sheet instead.
    if (openAfter && (p.video || p.audio)) return setWatching(asItem(p));
    if (openAfter) return onPreview({ url: p.url, title: p.title, site: p.site, image: p.image });
    const id = saved.get(sameUrl(p.url));
    if (id) return openAfter ? onOpen(id) : undefined;
    setSavingUrl(p.url);
    // An episode is looked up in its feed, which has its audio.
    await onSave(p.url, { openAfter, feed: p.audio ? p.source : undefined });
    setSavingUrl(null);
  };
  // Hidden at once; told to the server once Undo has had its five seconds.
  const hide = (p: DiscoverPick) => {
    setHidden((h) => new Set(h).add(p.url));
    let undone = false;
    showToast("Hidden from Discover", () => {
      undone = true;
      setHidden((h) => {
        const n = new Set(h);
        n.delete(p.url);
        return n;
      });
    });
    if (!demo)
      setTimeout(() => {
        if (!undone)
          fetch("/api/discover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hide: p.url }) }).catch(() => {});
      }, 5200);
  };

  const picks = (data?.picks ?? []).filter((p) => !hidden.has(p.url));
  const [lead, ...rest] = picks;
  // The next three closest, then the rest by theme: themes with more than one piece get a section,
  // closest themes first; the odd ones out and the wildcards go together at the end.
  const top = rest.filter((p) => !p.wildcard && !FIXED_ORDER.includes(p.theme ?? "")).slice(0, 3);
  const others = rest.filter((p) => !top.includes(p));
  const byTheme = new Map<string, DiscoverPick[]>();
  for (const p of others.filter((p) => !p.wildcard)) byTheme.set(p.theme ?? "ideas", [...(byTheme.get(p.theme ?? "ideas") ?? []), p]);
  const avg = (list: DiscoverPick[]) => list.reduce((n, p) => n + p.match, 0) / list.length;
  // The news, Hacker News and history always come first, in that order; then the subjects, closest first.
  const rank = (id: string) => (FIXED_ORDER.includes(id) ? FIXED_ORDER.indexOf(id) : FIXED_ORDER.length);
  const themed = [...byTheme.entries()]
    .filter(([id, list]) => list.length > 1 || FIXED_ORDER.includes(id))
    .sort((a, b) => rank(a[0]) - rank(b[0]) || avg(b[1]) - avg(a[1]));
  const loose = [...[...byTheme.entries()].filter(([id, l]) => l.length === 1 && !FIXED_ORDER.includes(id)).flatMap(([, l]) => l), ...others.filter((p) => p.wildcard)];
  const sections = [
    ...themed.map(([id, items]) => ({ id, title: THEME_NAMES[id] ?? "More", items: mixKinds(items) })),
    ...(loose.length ? [{ id: "different", title: "Something different", items: loose }] : []),
  ];

  return (
    <div ref={root} className="mt-1">
      {/* Pull to refresh. */}
      {refreshing ? (
        <div className="flex h-9 justify-center">
          <CircleNotch size={18} className="mt-2 animate-spin text-ink-3" />
        </div>
      ) : (
        <div ref={spacer} className="flex justify-center overflow-hidden" style={{ height: 0 }}>
          <span ref={icon} className="mt-2 grid size-7 place-items-center text-ink-3" style={{ opacity: 0 }}>
            <ArrowClockwise size={18} />
          </span>
        </div>
      )}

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
              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-sunk">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <Img src={lead.image} alt="" loading="eager" onError={() => setBadImage(true)} className="size-full object-cover" />
                {lead.video || lead.audio ? <PlayBadge /> : null}
              </div>
            ) : null}
            <Meta p={lead} className="mt-4" />
            <h2 className="title-serif mt-1.5 text-[26px] leading-[1.18]">{lead.title}</h2>
            {lead.summary ? <p className="mt-2 line-clamp-3 text-[15px] leading-snug text-ink-2">{lead.summary}</p> : null}
            <Because p={lead} />
          </button>
          <Actions p={lead} saved={saved.has(sameUrl(lead.url))} saving={savingUrl === lead.url} onAdd={() => open(lead, false)} onHide={() => hide(lead)} />
        </article>
      ) : null}

      {/* The next few closest, then a section per theme, each a row to swipe through. */}
      {top.length ? (
        <section className="mt-8">
          <SectionTitle>Top picks</SectionTitle>
          <ul className="mt-1">
            {top.map((p) => (
              <li key={p.url} className="border-t border-line first:border-t-0">
                <div className="-mx-3 flex items-start gap-3 rounded-2xl px-3 py-4">
                  <div className="min-w-0 flex-1">
                    <button onClick={() => open(p, true)} className="block w-full text-left">
                      <Meta p={p} />
                      <h3 className="title-serif mt-1 text-[19px] leading-[1.25]">{p.title}</h3>
                      <Because p={p} />
                    </button>
                    <Actions p={p} saved={saved.has(sameUrl(p.url))} saving={savingUrl === p.url} onAdd={() => open(p, false)} onHide={() => hide(p)} />
                  </div>
                  <button onClick={() => open(p, true)} tabIndex={-1} aria-hidden className="shrink-0">
                    <FeedThumb url={p.url} image={p.image} video={Boolean(p.video || p.audio)} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {sections.map(({ id, title, items }) => (
        <section key={id} className="mt-9">
          <SectionTitle count={items.length}>{title}</SectionTitle>
          <div className="no-scrollbar -mx-5 mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain px-5 [&_img]:[-webkit-user-drag:none] pb-1 sm:-mx-8 sm:px-8" style={{ scrollPaddingInline: 20 }}>
            {items.map((p) => (
              <Card
                key={p.url}
                p={p}
                saved={saved.has(sameUrl(p.url))}
                saving={savingUrl === p.url}
                onOpen={() => open(p, true)}
                onAdd={() => open(p, false)}
                onHide={() => hide(p)}
              />
            ))}
          </div>
        </section>
      ))}

      <VideoSheet
        item={watching}
        onClose={() => setWatching(null)}
        saved={Boolean(watching && saved.has(sameUrl(watching.url)))}
        saving={Boolean(watching && savingUrl === watching.url)}
        onAdd={async (it) => {
          setSavingUrl(it.url);
          await onSave(it.url, { feed: it.audio ? it.feed : undefined });
          setSavingUrl(null);
        }}
      />

      {data && !picks.length ? (
        <p className="mt-4 text-[15px] leading-relaxed text-ink-3">Nothing new to suggest. Pull down to look again.</p>
      ) : null}
      {data ? (
        <p className="mt-8 text-[12px] leading-snug text-ink-3">
          Based on the {data.basedOn} {data.basedOn === 1 ? "article" : "articles"} you’ve saved, counting most what you finished and
          highlighted. The news is the latest from each paper. Picked again every morning.
        </p>
      ) : null}
    </div>
  );
});

function SectionTitle({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <h2 className="flex items-baseline justify-between">
      <span className="title-serif text-[23px] leading-none">{children}</span>
      {count ? <span className="text-[12px] tabular-nums text-ink-3">{count}</span> : null}
    </h2>
  );
}

/** A pick in a themed row: picture, where it's from, title, Add and hide. */
function Card({
  p,
  saved,
  saving,
  onOpen,
  onAdd,
  onHide,
}: {
  p: DiscoverPick;
  saved: boolean;
  saving: boolean;
  onOpen: () => void;
  onAdd: () => void;
  onHide: () => void;
}) {
  const [bad, setBad] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  // News feeds often send no picture; the page's own share image fills in.
  const image = useShareImage(p.url, p.image, frame);
  return (
    <article className="w-[236px] shrink-0 snap-start">
      <button onClick={onOpen} className="block w-full text-left">
        <div ref={frame} className="relative aspect-[16/10] overflow-hidden rounded-xl bg-sunk">
          {image && !bad ? (
            // eslint-disable-next-line @next/next/no-img-element
            <Img src={image} alt="" onError={() => setBad(true)} className="size-full object-cover" />
          ) : image === undefined ? null : (
            <CoverArt seed={p.url} />
          )}
          {p.video || p.audio ? <PlayBadge /> : null}
        </div>
        <Meta p={p} className="mt-2.5" />
        <h3 className="title-serif mt-1 line-clamp-3 text-[17px] leading-[1.25]">{p.title}</h3>
      </button>
      <Actions p={p} saved={saved} saving={saving} onAdd={onAdd} onHide={onHide} />
    </article>
  );
}

/** Which of your articles it's most like, so you can see what's driving it. */
function Because({ p }: { p: DiscoverPick }) {
  if (!p.because || p.wildcard) return null;
  return <p className="mt-1.5 line-clamp-1 text-[12px] text-ink-3">Like “{p.because}”</p>;
}

function Meta({ p, className = "" }: { p: DiscoverPick; className?: string }) {
  const at = p.published ? Date.parse(p.published) : NaN;
  // The news says how long ago; everything else gives the date.
  const when = Number.isNaN(at) ? "" : p.fixed ? ago(at) : dateFmt.format(new Date(at));
  const kind = p.video ? "Video" : p.audio ? "Podcast" : "";
  const length = p.duration ? `${Math.round(p.duration / 60)} min` : "";
  const parts = [p.site, [kind, length].filter(Boolean).join(" "), when].filter(Boolean);
  return (
    <p className={`flex items-center gap-1.5 text-[12px] text-ink-3 ${className}`}>
      {p.fixed ? null : p.wildcard ? (
        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-ink-2">
          <Shuffle size={12} weight="bold" /> Different
        </span>
      ) : null}
      <span className="min-w-0 truncate">
        {p.wildcard && !p.fixed ? "· " : ""}
        {parts.join(" · ")}
      </span>
    </p>
  );
}

/** Videos, episodes and articles taken in turn, each kind keeping its own order, so a row is a mix. */
function mixKinds(items: DiscoverPick[]): DiscoverPick[] {
  const kinds = [items.filter((p) => p.video), items.filter((p) => p.audio), items.filter((p) => !p.video && !p.audio)].filter((k) => k.length);
  const out: DiscoverPick[] = [];
  for (let i = 0; out.length < items.length; i++) for (const k of kinds) if (k[i]) out.push(k[i]);
  return out;
}

function ago(t: number) {
  const mins = Math.max(1, Math.round((Date.now() - t) / 60_000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : dateFmt.format(new Date(t));
}

function PlayBadge() {
  return (
    <span className="absolute inset-0 grid place-items-center">
      <span className="grid size-9 place-items-center rounded-full bg-black/55 text-white">
        <Play size={14} weight="fill" className="ml-px" />
      </span>
    </span>
  );
}

/** A video or episode pick, in the shape the player sheet takes. */
function asItem(p: DiscoverPick): FeedItem {
  return {
    feed: p.source,
    feedTitle: p.site,
    title: p.title,
    url: p.url,
    published: p.published,
    summary: p.summary,
    image: p.image,
    video: p.video,
    audio: p.audio,
    duration: p.duration,
    description: p.description,
  };
}

function Actions({ p, saved, saving, onAdd, onHide }: { p: DiscoverPick; saved: boolean; saving: boolean; onAdd: () => void; onHide: () => void }) {
  return (
    <div className="mt-2.5 flex items-center gap-2">
      <AddButton saved={saved} saving={saving} onAdd={onAdd} />
      {saved ? null : (
        <button onClick={onHide} aria-label="Not for me" title="Not for me" className="hit grid size-7 place-items-center rounded-full text-ink-3 hover:text-ink-2 active:scale-95">
          <EyeSlash size={14} />
        </button>
      )}
    </div>
  );
}

/**
 * Pull down at the very top of Discover to refresh. The indicator follows the finger through a ref,
 * so the list doesn't redraw on every move.
 */
function usePullToRefresh(onRefresh: () => void, busy: boolean, root: React.RefObject<HTMLDivElement | null>, spacer: React.RefObject<HTMLDivElement | null>, icon: React.RefObject<HTMLSpanElement | null>) {
  const start = useRef<number | null>(null);
  const pulled = useRef(0);
  useEffect(() => {
    const show = (px: number) => {
      pulled.current = px;
      if (spacer.current) spacer.current.style.height = `${px}px`;
      if (icon.current) {
        icon.current.style.opacity = String(Math.min(1, px / 64));
        icon.current.style.transform = `rotate(${px * 3}deg)`;
      }
    };
    const down = (e: TouchEvent) => {
      // Only from Discover itself, not a sheet or the tab bar.
      const inside = root.current?.contains(e.target as Node);
      start.current = inside && window.scrollY <= 0 && !busy ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      const d = e.touches[0].clientY - start.current;
      show(d > 0 && window.scrollY <= 0 ? Math.min(110, d * 0.5) : 0);
    };
    const up = () => {
      if (start.current !== null && pulled.current >= 64) onRefresh();
      start.current = null;
      show(0);
    };
    const cancel = () => {
      start.current = null;
      show(0);
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", up);
    window.addEventListener("touchcancel", cancel);
    return () => {
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", up);
      window.removeEventListener("touchcancel", cancel);
    };
  }, [onRefresh, busy, root, spacer, icon]);
}
