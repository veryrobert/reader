import "server-only";
import { createHash } from "node:crypto";
import type { ArticleState, Feed, UserState } from "./types";
import { listPaths, readFresh, readStored, remove, save } from "./storage";

// Everything that changes as you read: positions, archive, highlights, and your feeds.
//
// Each article's state and each feed is its own small file. Nothing is read, changed and written back:
// the app sends an article's whole state and it replaces the file, and a feed is a file that's added or
// deleted. Reading a file back through the storage CDN can be up to a minute stale, so a read-change-write
// of one shared file could quietly drop a change made moments before (a second feed added straight after
// the first, say). Separate files written whole can't.

const ARTICLES = "state/articles/";
const FEEDS = "state/feeds/";
const REMOVED = "state/feeds-removed/";
const ORDER = "state/feed-order.json"; // the order you dragged your feeds into
const LEGACY = "user/state.json"; // the single file used before, read for anything not yet moved across

const feedPath = (url: string) => `${FEEDS}${createHash("sha256").update(url).digest("hex").slice(0, 20)}.json`;

async function readLegacy(): Promise<UserState> {
  const raw = await readFresh(LEGACY);
  try {
    const data = raw ? (JSON.parse(raw) as Partial<UserState>) : {};
    return { articles: data.articles ?? {}, feeds: data.feeds ?? [] };
  } catch {
    return { articles: {}, feeds: [] };
  }
}

async function readAll<T>(prefix: string, { strict = false } = {}): Promise<{ key: string; value: T }[]> {
  const files = await listPaths(prefix);
  const out = await Promise.all(
    files.map(async (f) => {
      // Straight from storage rather than a cached copy: these files change. One retry through the
      // ordinary address if the uncached read fails.
      let raw = f.url.startsWith("http")
        ? await fetch(`${f.url}?cache=0&t=${Date.now()}`, { cache: "no-store" })
            .then((r) => (r.ok ? r.text() : null))
            .catch(() => null)
        : null;
      if (raw === null) raw = await readStored(f).catch(() => null);
      // A feed that can't be read is an error, not a feed that's gone: the app keeps what it has.
      if (raw === null && strict) throw new Error(`Couldn't read ${f.pathname}`);
      try {
        return raw ? { key: f.pathname.slice(prefix.length).replace(/\.json$/, ""), value: JSON.parse(raw) as T } : null;
      } catch {
        return null;
      }
    }),
  );
  return out.filter((x): x is { key: string; value: T } => Boolean(x));
}

export async function readFeeds(): Promise<Feed[]> {
  const [files, legacy, removed] = await Promise.all([readAll<Feed>(FEEDS, { strict: true }), readLegacy(), readRemovedFeeds()]);
  const byUrl = new Map<string, Feed>();
  for (const f of legacy.feeds) if (!removed.has(f.url)) byUrl.set(f.url, f);
  for (const { value } of files) byUrl.set(value.url, value);
  // In the order you set; feeds added since go at the end, oldest first.
  const order = await readFeedOrder();
  const rank = new Map(order.map((u, i) => [u, i]));
  return [...byUrl.values()].sort(
    (a, b) =>
      (rank.get(a.url) ?? Infinity) - (rank.get(b.url) ?? Infinity) || (a.addedAt ?? "").localeCompare(b.addedAt ?? ""),
  );
}

async function readFeedOrder(): Promise<string[]> {
  try {
    const raw = await readFresh(ORDER);
    const urls = raw ? (JSON.parse(raw) as { urls?: unknown }).urls : [];
    return Array.isArray(urls) ? urls.filter((u): u is string => typeof u === "string") : [];
  } catch {
    return [];
  }
}

/** Save the order of your feeds: the whole list, written in one go. */
export async function writeFeedOrder(urls: string[]) {
  await save(ORDER, JSON.stringify({ urls: urls.slice(0, 500) }), "application/json", 60);
}

export async function readState(): Promise<UserState> {
  const [files, legacy, feeds] = await Promise.all([readAll<ArticleState>(ARTICLES), readLegacy(), readFeeds()]);
  const articles: Record<string, ArticleState> = { ...legacy.articles };
  for (const { key, value } of files) articles[key] = value;
  for (const [id, a] of Object.entries(articles)) if ((a as { removed?: boolean }).removed) delete articles[id];
  return { articles, feeds };
}

/** Replace an article's state with what the app sends (null clears it). */
export async function writeArticle(id: string, state: ArticleState | null) {
  if (state === null) {
    // A marker rather than a delete, so an older copy in the previous single file can't come back.
    await save(`${ARTICLES}${id}.json`, JSON.stringify({ removed: true }), "application/json", 60);
    return null;
  }
  const value = { ...state, updatedAt: new Date().toISOString() };
  await save(`${ARTICLES}${id}.json`, JSON.stringify(value), "application/json", 60);
  return value;
}

export async function addFeed(feed: Feed) {
  await save(feedPath(feed.url), JSON.stringify(feed), "application/json");
  await forgetRemoval(feed.url);
  return readFeedsWith(feed);
}

export async function removeFeed(url: string) {
  await remove(feedPath(url));
  // Feeds from the previous single file are hidden with a marker, since that file isn't rewritten.
  await save(`${REMOVED}${feedPath(url).slice(FEEDS.length)}`, JSON.stringify({ url }), "application/json");
  const feeds = await readFeeds();
  return feeds.filter((f) => f.url !== url);
}

async function readRemovedFeeds(): Promise<Set<string>> {
  const files = await readAll<{ url: string }>(REMOVED, { strict: true });
  return new Set(files.map((f) => f.value.url));
}

async function forgetRemoval(url: string) {
  await remove(`${REMOVED}${feedPath(url).slice(FEEDS.length)}`).catch(() => {});
}

/** The feed list including one just added, in case the listing hasn't caught up with it yet. */
async function readFeedsWith(feed: Feed) {
  const feeds = await readFeeds();
  return feeds.some((f) => f.url === feed.url) ? feeds : [...feeds, feed];
}
