// Turns any address someone pastes or shares into the feed to follow: a site, a Substack, Ghost, Medium
// or WordPress blog, a YouTube channel or video, an Apple Podcasts, Overcast or Pocket Casts link, a
// Bluesky or Mastodon profile, a subreddit or Hacker News.
//
// Written to be ported to Swift as it stands: no DOM, only regular expressions over the page, and every
// fetch goes through the `get` function it's given, so tests run on saved pages. The cases in
// tests/fixtures/feed-finder/cases.json are shared with the Swift tests.

export type SourceKind = "writer" | "site" | "podcast" | "channel";

export type FoundFeed = {
  feed: string;
  kind: SourceKind;
  /** Which rule found it, e.g. "substack" or "page link". */
  via: string;
  title?: string;
};

export type Fetched = { url: string; status: number; body: string; type?: string };
/** Fetches a page or feed. Should follow redirects and report the final address. */
export type Get = (url: string) => Promise<Fetched>;

export class NoFeed extends Error {}

const MASTODON_HOSTS = new Set([
  "mastodon.social", "mastodon.online", "mstdn.social", "mas.to", "hachyderm.io", "fosstodon.org",
  "infosec.exchange", "sigmoid.social", "mastodon.ie", "techhub.social", "journa.host", "mastodon.world",
  "social.coop", "aus.social", "mathstodon.xyz", "masto.ai", "universeodon.com", "mstdn.ca",
]);

/** An address as typed: "example.com", "@user@instance", "r/name" or a full link. */
export function normalise(input: string): string {
  const s = input.trim().replace(/^<|>$/g, "");
  const handle = s.match(/^@?([\w.-]+)@([\w-]+(?:\.[\w-]+)+)$/);
  if (handle) return `https://${handle[2].toLowerCase()}/@${handle[1]}`;
  const sub = s.match(/^\/?r\/(\w+)\/?$/i);
  if (sub) return `https://www.reddit.com/r/${sub[1]}`;
  if (/^feed:\/\//i.test(s)) return s.replace(/^feed:\/\//i, "https://");
  if (/^feed:https?:/i.test(s)) return s.slice(5);
  if (!/^[a-z][\w+.-]*:/i.test(s)) return `https://${s}`;
  return s;
}

const host = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
const yt = (q: string) => `https://www.youtube.com/feeds/videos.xml?${q}`;
const CHANNEL_ID = /^UC[\w-]{22}$/;

/**
 * The feed for an address when the address alone says it, with no fetching: Substack, Medium, Bluesky,
 * known Mastodon servers, Reddit, Hacker News, YouTube channel ids and playlists, Buttondown, Tumblr and
 * GitHub. Null when the page has to be read.
 */
export function feedFromAddress(address: string): FoundFeed | null {
  let u: URL;
  try {
    u = new URL(normalise(address));
  } catch {
    return null;
  }
  const h = host(u);
  const path = u.pathname.replace(/\/+$/, "");
  const parts = path.split("/").filter(Boolean);

  // Substack: name.substack.com. A substack.com/@name profile can belong to any newsletter, so its page is read.
  if (h.endsWith(".substack.com") && h !== "www.substack.com")
    return { feed: `https://${h}/feed`, kind: "writer", via: "substack" };

  // Medium: medium.com/@user, medium.com/publication, user.medium.com.
  if (h === "medium.com" && parts[0] && parts[0] !== "feed" && parts[0] !== "tag" && parts[0] !== "m")
    return { feed: `https://medium.com/feed/${parts[0]}`, kind: "writer", via: "medium" };
  if (h === "medium.com" && parts[0] === "tag" && parts[1])
    return { feed: `https://medium.com/feed/tag/${parts[1]}`, kind: "site", via: "medium" };
  if (h.endsWith(".medium.com") && h !== "medium.com")
    return { feed: `https://medium.com/feed/@${h.slice(0, -".medium.com".length)}`, kind: "writer", via: "medium" };

  // Buttondown and Tumblr.
  if ((h === "buttondown.com" || h === "buttondown.email") && parts[0] && !["login", "register", "features", "pricing"].includes(parts[0]))
    return { feed: `https://buttondown.com/${parts[0]}/rss`, kind: "writer", via: "buttondown" };
  if (h.endsWith(".tumblr.com")) return { feed: `https://${h}/rss`, kind: "writer", via: "tumblr" };

  // Bluesky: bsky.app/profile/handle-or-did, which has its own feed of posts.
  if (h === "bsky.app" && parts[0] === "profile" && parts[1])
    return { feed: `https://bsky.app/profile/${parts[1]}/rss`, kind: "writer", via: "bluesky" };

  // Mastodon: server/@user. Any server works the same way, but only known ones are taken on the
  // address alone; others are read first, and their page names the feed.
  if (MASTODON_HOSTS.has(h) && parts[0]?.startsWith("@") && parts[0].length > 1)
    return { feed: `https://${u.hostname.toLowerCase()}/${parts[0]}.rss`, kind: "writer", via: "mastodon" };

  // Reddit: a subreddit, a user, or a subreddit's top or new.
  if (h === "reddit.com" || h === "old.reddit.com" || h === "new.reddit.com") {
    if (parts[0] === "r" && parts[1]) {
      const sort = ["top", "new", "hot", "rising"].includes(parts[2] ?? "") ? `${parts[2]}/` : "";
      return { feed: `https://www.reddit.com/r/${parts[1]}/${sort}.rss`, kind: "site", via: "reddit" };
    }
    if ((parts[0] === "user" || parts[0] === "u") && parts[1])
      return { feed: `https://www.reddit.com/user/${parts[1]}/.rss`, kind: "writer", via: "reddit" };
  }

  // Hacker News, through hnrss.org.
  if (h === "news.ycombinator.com") {
    const page = parts[0] ?? "news";
    const id = u.searchParams.get("id");
    if (page === "item" && id) return { feed: `https://hnrss.org/item?id=${id}`, kind: "site", via: "hacker news" };
    if ((page === "user" || page === "submitted") && id) return { feed: `https://hnrss.org/submitted?id=${id}`, kind: "writer", via: "hacker news" };
    if (page === "from" && u.searchParams.get("site")) return { feed: `https://hnrss.org/newest?q=${encodeURIComponent(u.searchParams.get("site")!)}`, kind: "site", via: "hacker news" };
    const map: Record<string, string> = { news: "frontpage", front: "frontpage", best: "best", newest: "newest", ask: "ask", show: "show", jobs: "jobs", active: "active" };
    if (map[page]) return { feed: `https://hnrss.org/${map[page]}`, kind: "site", via: "hacker news", title: "Hacker News" };
  }
  if (h === "hn.algolia.com" && u.searchParams.get("query"))
    return { feed: `https://hnrss.org/newest?q=${encodeURIComponent(u.searchParams.get("query")!)}`, kind: "site", via: "hacker news" };
  if (h === "hnrss.org") return { feed: u.toString(), kind: "site", via: "hacker news" };

  // YouTube: a channel id, a playlist or an old /user/ name says it; handles and videos need the page.
  if (h === "youtube.com" || h === "music.youtube.com") {
    if (path === "/feeds/videos.xml") return { feed: u.toString().replace("://youtube.com", "://www.youtube.com"), kind: "channel", via: "youtube" };
    if (parts[0] === "channel" && CHANNEL_ID.test(parts[1] ?? "")) return { feed: yt(`channel_id=${parts[1]}`), kind: "channel", via: "youtube" };
    const list = u.searchParams.get("list");
    if (path === "/playlist" && list) return { feed: yt(`playlist_id=${list}`), kind: "channel", via: "youtube" };
    if (parts[0] === "user" && parts[1]) return { feed: yt(`user=${parts[1]}`), kind: "channel", via: "youtube" };
  }

  // GitHub: a repository's releases.
  if (h === "github.com" && parts.length === 2) return { feed: `https://github.com/${parts[0]}/${parts[1]}/releases.atom`, kind: "site", via: "github" };

  // Apple Podcasts and Overcast give the show's Apple id; that still needs a lookup.
  return null;
}

/** The Apple Podcasts id in an Apple Podcasts or Overcast link ("id1234567", "itunes1234567"). */
export function applePodcastId(address: string): string | null {
  try {
    const u = new URL(normalise(address));
    const h = host(u);
    if (h === "podcasts.apple.com" || h === "itunes.apple.com") return u.pathname.match(/\/id(\d{5,})/)?.[1] ?? u.searchParams.get("id");
    if (h === "overcast.fm") return u.pathname.match(/^\/itunes(\d{5,})/)?.[1] ?? null;
    return null;
  } catch {
    return null;
  }
}

/** Apple's free lookup, which gives a show's feed for its id. */
export const appleLookup = (id: string) => `https://itunes.apple.com/lookup?id=${id}&entity=podcast`;

/** Whether a body is a feed: RSS, Atom, RDF or JSON Feed. */
export function isFeed(body: string, type = ""): boolean {
  const head = body.slice(0, 2000).replace(/^\uFEFF/, "").trimStart();
  if (/^\{/.test(head)) return /"version"\s*:\s*"https:\/\/jsonfeed\.org\/version/.test(head);
  if (/html/i.test(type) && !/xml/i.test(type) && /^<!doctype html/i.test(head)) return false;
  return /<(rss|feed|rdf:RDF)[\s>]/i.test(head);
}

/** A feed's own title, for showing before following it. */
export function feedTitle(body: string): string | undefined {
  const json = body.trimStart().startsWith("{") ? body.match(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1] : undefined;
  if (json) return JSON.parse(`"${json}"`) as string;
  const m = body.match(/<(?:channel|feed)[\s>][\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decode(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim() || undefined : undefined;
}

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** The attributes of one tag, lower-cased names, decoded values. */
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}

const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => attrs(m[0]));

function absolute(href: string, base: string): string | null {
  try {
    const u = new URL(href.trim(), base);
    return /^https?:$/.test(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}

const FEED_TYPE = /^application\/(rss|atom|feed|rdf)\+(xml|json)$|^application\/(rss|atom)$|^text\/xml$|^application\/xml$/i;

/**
 * The feeds a page names in its head, best first. Comment feeds are left out (a WordPress home page
 * sometimes names only its comments feed), and feeds for one tag, category or author go last.
 */
export function feedsInHtml(html: string, base: string): string[] {
  const found: { url: string; score: number }[] = [];
  for (const a of tags(html, "link")) {
    const rel = (a.rel ?? "").toLowerCase().split(/\s+/);
    if (!rel.includes("alternate") || !FEED_TYPE.test(a.type ?? "")) continue;
    const url = absolute(a.href ?? "", base);
    if (!url) continue;
    const label = `${a.title ?? ""} ${url}`.toLowerCase();
    if (/\bcomments?\b|\/comments\/|oembed/.test(label)) continue;
    const score = /\/(tag|category|topics?|author)\//.test(url) ? -1 : 0;
    found.push({ url, score });
  }
  const seen = new Set<string>();
  return found
    .map((f, i) => ({ ...f, i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((f) => f.url)
    .filter((u) => (seen.has(u) ? false : (seen.add(u), true)));
}

/** What made the page, from its generator tag and the places it loads things from. */
export function platformOf(html: string): "wordpress" | "ghost" | "substack" | "beehiiv" | "squarespace" | "blogger" | null {
  const gen = tags(html, "meta").find((m) => (m.name ?? "").toLowerCase() === "generator")?.content?.toLowerCase() ?? "";
  if (gen.startsWith("wordpress")) return "wordpress";
  if (gen.startsWith("ghost")) return "ghost";
  if (gen.startsWith("blogger")) return "blogger";
  if (/substackcdn\.com|substack\.com\/api/.test(html)) return "substack";
  if (/beehiiv\.com/.test(html) && /beehiiv/.test(gen + html.slice(0, 20000))) return "beehiiv";
  if (/squarespace/.test(gen)) return "squarespace";
  if (/\/wp-content\/|\/wp-includes\//.test(html)) return "wordpress";
  return null;
}

/** The feed path each platform uses, from the site's root. */
const PLATFORM_FEED: Record<string, string> = {
  wordpress: "/feed/",
  ghost: "/rss/",
  substack: "/feed",
  blogger: "/feeds/posts/default",
  squarespace: "?format=rss",
};

/** The YouTube channel a channel, handle or video page belongs to. */
export function youTubeChannelIn(html: string): string | null {
  const rss = feedsInHtml(html, "https://www.youtube.com/").find((u) => u.includes("channel_id="));
  if (rss) return new URL(rss).searchParams.get("channel_id");
  for (const re of [
    /<meta\s+itemprop="(?:channelId|identifier)"\s+content="(UC[\w-]{22})"/,
    /<link\s+rel="canonical"\s+href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/,
    /"externalId"\s*:\s*"(UC[\w-]{22})"/,
    /"channelId"\s*:\s*"(UC[\w-]{22})"/,
  ]) {
    const m = html.match(re);
    if (m) return m[1];
  }
  return null;
}

/** A show's Apple id named in a podcast app's page (Overcast and Pocket Casts link to Apple). */
function appleIdIn(html: string): string | null {
  return html.match(/(?:podcasts|itunes)\.apple\.com\/[^"'\s]*?\/id(\d{5,})/)?.[1] ?? html.match(/(?:overcast\.fm)?\/itunes(\d{5,})/)?.[1] ?? null;
}

/** A podcast feed address written out in a podcast app's page. */
function rssLinkIn(html: string, base: string): string | null {
  const fromHead = feedsInHtml(html, base)[0];
  if (fromHead) return fromHead;
  for (const a of tags(html, "a")) {
    const href = a.href ?? "";
    if (/(\.rss|\.xml|\/rss|\/feed)(\/|\?|$)|feeds\.|\/feed\//i.test(href) && !/apple\.com|overcast\.fm|pca\.st|pocketcasts\.com/.test(href)) {
      const url = absolute(href, base);
      if (url) return url;
    }
  }
  return null;
}

const COMMON_PATHS = ["/feed", "/rss", "/feed.xml", "/rss.xml", "/atom.xml", "/index.xml", "/feed/"];

/**
 * The feed for any address. Rules on the address come first; then the page is read for its feed link,
 * what built it, or (for podcast apps and YouTube) the show or channel it's about; last, the usual paths.
 * Throws NoFeed when nothing is found.
 */
export async function findFeed(input: string, get: Get): Promise<FoundFeed> {
  const address = normalise(input);
  const direct = feedFromAddress(address);
  if (direct) return direct;

  const apple = applePodcastId(address);
  if (apple) return podcastFromApple(apple, get);

  let page: Fetched;
  try {
    page = await get(address);
  } catch {
    throw new NoFeed("That address couldn’t be reached.");
  }
  if (page.status >= 400) throw new NoFeed("That address couldn’t be reached.");
  const base = page.url || address;
  const u = new URL(base);
  const h = host(u);

  if (isFeed(page.body, page.type)) return { feed: base, kind: kindOfFeed(page.body), via: "feed", title: feedTitle(page.body) };

  // A redirect can land somewhere the address rules know, such as a custom domain's Substack.
  if (base !== address) {
    const after = feedFromAddress(base);
    if (after) return after;
  }

  if (h === "youtube.com" || h === "youtu.be") {
    const channel = youTubeChannelIn(page.body);
    if (channel) return { feed: yt(`channel_id=${channel}`), kind: "channel", via: "youtube" };
    throw new NoFeed("Couldn’t find the channel for that video.");
  }

  // A Substack profile names the writer's newsletter in the page's data.
  if (h === "substack.com" && u.pathname.startsWith("/@")) {
    const custom = page.body.match(/"custom_domain"\s*:\s*"([\w.-]+)"/)?.[1];
    const sub = page.body.match(/"subdomain"\s*:\s*"([\w-]+)"/)?.[1];
    if (custom || sub) return { feed: custom ? `https://${custom}/feed` : `https://${sub}.substack.com/feed`, kind: "writer", via: "substack profile" };
    throw new NoFeed("Couldn’t find that writer’s newsletter.");
  }

  if (h === "overcast.fm" || h === "pca.st" || h === "pocketcasts.com" || h === "play.pocketcasts.com" || h === "castro.fm" || h === "castbox.fm") {
    const rss = rssLinkIn(page.body, base);
    if (rss) return { feed: rss, kind: "podcast", via: h };
    const id = appleIdIn(page.body);
    if (id) return podcastFromApple(id, get);
    throw new NoFeed("Couldn’t find that show’s feed.");
  }

  const linked = feedsInHtml(page.body, base);
  if (linked.length) {
    const platform = platformOf(page.body);
    const kind: SourceKind = platform === "substack" || platform === "ghost" || /\/@[\w.]+/.test(u.pathname) ? "writer" : "site";
    return { feed: linked[0], kind, via: platform ? `${platform} page link` : "page link" };
  }

  const platform = platformOf(page.body);
  if (platform && PLATFORM_FEED[platform]) {
    const feed = PLATFORM_FEED[platform].startsWith("?") ? `${u.origin}/${PLATFORM_FEED[platform]}` : `${u.origin}${PLATFORM_FEED[platform]}`;
    return { feed, kind: platform === "substack" || platform === "ghost" ? "writer" : "site", via: platform };
  }

  for (const p of COMMON_PATHS) {
    const tryUrl = `${u.origin}${p}`;
    const res = await get(tryUrl).catch(() => null);
    if (res && res.status < 400 && isFeed(res.body, res.type))
      return { feed: res.url || tryUrl, kind: kindOfFeed(res.body), via: "common path", title: feedTitle(res.body) };
  }
  throw new NoFeed("No feed found at that address.");
}

async function podcastFromApple(id: string, get: Get): Promise<FoundFeed> {
  const res = await get(appleLookup(id)).catch(() => null);
  if (!res || res.status >= 400) throw new NoFeed("Apple Podcasts couldn’t be reached.");
  try {
    const data = JSON.parse(res.body) as { results?: { feedUrl?: string; collectionName?: string }[] };
    const show = data.results?.find((r) => r.feedUrl);
    if (show?.feedUrl) return { feed: show.feedUrl, kind: "podcast", via: "apple podcasts", title: show.collectionName };
  } catch {}
  throw new NoFeed("That show doesn’t publish a public feed.");
}

/** Podcasts have audio enclosures; YouTube feeds have videos; the rest are writing. */
export function kindOfFeed(body: string): SourceKind {
  if (/<yt:channelId>|youtube\.com\/feeds/.test(body.slice(0, 5000))) return "channel";
  if (/<itunes:|<enclosure[^>]+type="audio\//i.test(body)) return "podcast";
  return "site";
}
