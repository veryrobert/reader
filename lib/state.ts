import "server-only";
import type { ArticleState, Feed, UserState } from "./types";
import { listPaths, readDoc, readFresh, readStored, updateDoc } from "./storage";

// Everything that changes as you read: positions, archive, highlights, and your feeds, in one file
// (state/user.json). Reading it is one storage read, where it used to be several listings and a read per
// article, which used up the free storage plan's monthly allowance of operations. Changes are made with a
// conditional write: if something else changed the file since it was read, it's read again and the change
// redone, so nothing is lost when two changes land together.
//
// The older layout (a file per article and per feed) is read once to fill the new file, then left alone.

const ARTICLES = "state/articles/";
const FEEDS = "state/feeds/";
const REMOVED = "state/feeds-removed/";
const ORDER = "state/feed-order.json"; // the order you dragged your feeds into
const LEGACY = "user/state.json"; // the single file used before, read for anything not yet moved across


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

async function oldFeeds(): Promise<Feed[]> {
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

async function readRemovedFeeds(): Promise<Set<string>> {
  const files = await readAll<{ url: string }>(REMOVED, { strict: true });
  return new Set(files.map((f) => f.value.url));
}

async function oldState(): Promise<UserState> {
  const [files, legacy, feeds] = await Promise.all([readAll<ArticleState>(ARTICLES), readLegacy(), oldFeeds()]);
  const articles: Record<string, ArticleState> = { ...legacy.articles };
  for (const { key, value } of files) articles[key] = value;
  for (const [id, a] of Object.entries(articles)) if ((a as { removed?: boolean }).removed) delete articles[id];
  return { articles, feeds };
}


const USER = "state/user.json";

/** The state from the older layout, to start the new file with. */
async function migrate(): Promise<UserState> {
  try {
    return await oldState();
  } catch {
    return { articles: {}, feeds: [] };
  }
}

export async function readState(): Promise<UserState> {
  const { text } = await readDoc(USER);
  if (text) {
    const s = JSON.parse(text) as Partial<UserState>;
    return { articles: s.articles ?? {}, feeds: s.feeds ?? [] };
  }
  // First time: build the file from the older layout.
  return updateDoc<UserState>(USER, migrate, () => {});
}

export async function readFeeds(): Promise<Feed[]> {
  return (await readState()).feeds;
}

/** Replace an article's state with what the app sends (null clears it). */
export async function writeArticle(id: string, state: ArticleState | null) {
  const value = state === null ? null : { ...state, updatedAt: new Date().toISOString() };
  await updateDoc<UserState>(USER, migrate, (s) => {
    if (value) s.articles[id] = value;
    else delete s.articles[id];
  });
  return value;
}

export async function addFeed(feed: Feed) {
  const s = await updateDoc<UserState>(USER, migrate, (s) => {
    if (!s.feeds.some((f) => f.url === feed.url)) s.feeds.push(feed);
  });
  return s.feeds;
}

export async function removeFeed(url: string) {
  const s = await updateDoc<UserState>(USER, migrate, (s) => {
    s.feeds = s.feeds.filter((f) => f.url !== url);
  });
  return s.feeds;
}

/** Put your feeds in the order you dragged them into; any not named keep their place at the end. */
export async function writeFeedOrder(urls: string[]) {
  await updateDoc<UserState>(USER, migrate, (s) => {
    const rank = new Map(urls.map((u, i) => [u, i]));
    s.feeds = s.feeds
      .map((f, i) => ({ f, i }))
      .sort((a, b) => (rank.get(a.f.url) ?? 1e6 + a.i) - (rank.get(b.f.url) ?? 1e6 + b.i))
      .map((x) => x.f);
  });
}
