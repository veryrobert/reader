import "server-only";
import { sharper } from "./urls";
import { DOMParser, parseHTML } from "linkedom";
import type { FeedItem } from "./types";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

type Parsed = { title: string; site?: string; items: Omit<FeedItem, "feed" | "feedTitle">[] };

const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? "";
const strip = (html: string) =>
  html ? (parseHTML(`<div>${html}</div>`).document.querySelector("div")?.textContent ?? "").replace(/\s+/g, " ").trim() : "";

async function get(url: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.8" },
      redirect: "follow",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`The feed returned ${res.status}`);
    return { body: await res.text(), url: res.url || url };
  } finally {
    clearTimeout(t);
  }
}

/** "1:02:03", "62:03" or "3723" as seconds. */
function seconds(value: string): number | undefined {
  if (!value) return undefined;
  const parts = value.split(":").map(Number);
  if (parts.some(Number.isNaN)) return undefined;
  const total = parts.reduce((sum, n) => sum * 60 + n, 0);
  return total > 0 ? Math.round(total) : undefined;
}

/** Show notes as plain paragraphs, keeping the breaks between them and the addresses of their links. */
function notes(html: string): string {
  if (!html) return "";
  if (!/<[a-z][\s\S]*>/i.test(html)) return html.trim();
  const { document } = parseHTML(`<div>${html}</div>`);
  const root = document.querySelector("div")!;
  // A link whose text isn't its address keeps the address after it, so it can still be tapped.
  root.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href") ?? "";
    const label = (a.textContent ?? "").trim();
    if (/^https?:/.test(href) && !label.includes(href.replace(/^https?:\/\//, "").replace(/\/$/, ""))) a.textContent = `${label} (${href})`;
  });
  root.querySelectorAll("br").forEach((br) => br.replaceWith(document.createTextNode("\n")));
  root.querySelectorAll("p, li, h1, h2, h3, h4, div, blockquote").forEach((el) => el.append(document.createTextNode("\n\n")));
  return (root.textContent ?? "").replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The video id in a YouTube watch, short or youtu.be address. */
/** A post's summary, without the headline many feeds repeat at its start. */
export function summaryOf(title: string, summary: string): string | undefined {
  let s = summary.trim();
  const t = title.trim();
  if (t && s.toLowerCase().startsWith(t.toLowerCase())) s = s.slice(t.length).replace(/^[\s:.\-–—|]+/, "");
  return s.slice(0, 220) || undefined;
}

export function youTubeId(url: string): string | undefined {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m)\./, "");
    if (host === "youtu.be") return u.pathname.slice(1) || undefined;
    if (host !== "youtube.com") return undefined;
    if (u.pathname === "/watch") return u.searchParams.get("v") ?? undefined;
    return u.pathname.match(/^\/(shorts|live|embed)\/([\w-]{6,})/)?.[2];
  } catch {
    return undefined;
  }
}

/** A post's picture, from the places feeds put one, or the first image in its text. */
function imageOf(el: Element, html: string, abs: (href: string) => string): string | undefined {
  const tag = (name: string) => Array.from(el.getElementsByTagName(name));
  const candidates = [
    ...tag("media:content")
      .filter((m) => (m.getAttribute("medium") ?? "image") === "image" || /^image\//.test(m.getAttribute("type") ?? ""))
      // Biggest first, where a feed gives several sizes.
      .sort((a, b) => Number(b.getAttribute("width") ?? 0) - Number(a.getAttribute("width") ?? 0))
      .map((m) => m.getAttribute("url")),
    ...tag("media:thumbnail").map((m) => m.getAttribute("url")),
    ...tag("enclosure")
      .filter((m) => /^image\//.test(m.getAttribute("type") ?? ""))
      .map((m) => m.getAttribute("url")),
    ...tag("itunes:image").map((m) => m.getAttribute("href")),
    html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1],
  ];
  for (const c of candidates) {
    const url = c ? abs(c.replace(/&amp;/g, "&")) : "";
    if (url.startsWith("http") && !/\/(undefined|null)$/.test(url)) return sharper(url);
  }
  return undefined;
}

function parse(xml: string, base: string): Parsed | null {
  const doc = new DOMParser().parseFromString(xml, "text/xml") as unknown as Document;
  const abs = (href: string) => {
    try {
      return new URL(href, base).toString();
    } catch {
      return "";
    }
  };
  const channel = doc.querySelector("channel");
  if (channel) {
    // A podcast's own artwork, for episodes without their own.
    const showArt =
      Array.from(channel.children).find((c) => c.tagName.toLowerCase() === "itunes:image")?.getAttribute("href") ||
      text(channel.querySelector("image > url")) ||
      undefined;
    const items = Array.from(doc.querySelectorAll("item")).map((it) => {
      const html = text(it.getElementsByTagName("content:encoded")[0]) || text(it.querySelector("description"));
      const enclosure = Array.from(it.getElementsByTagName("enclosure")).find((e) => /^audio\//.test(e.getAttribute("type") ?? "") || /\.(mp3|m4a|aac|ogg|opus)(\?|$)/i.test(e.getAttribute("url") ?? ""));
      const audio = enclosure ? abs(enclosure.getAttribute("url") ?? "") : "";
      const link = abs(text(it.querySelector("link"))) || (/^https?:/.test(text(it.querySelector("guid"))) ? abs(text(it.querySelector("guid"))) : "");
      return {
        title: strip(text(it.querySelector("title"))) || "Untitled",
        url: link || audio,
        published: text(it.querySelector("pubDate")) || text(it.getElementsByTagName("dc:date")[0]) || undefined,
        summary: summaryOf(strip(text(it.querySelector("title"))), strip(text(it.querySelector("description")) || html)),
        image: imageOf(it, html, abs) || (audio && showArt ? abs(showArt) : undefined),
        ...(audio
          ? {
              audio,
              duration: seconds(text(it.getElementsByTagName("itunes:duration")[0])),
              description: notes(html).slice(0, 6000) || undefined,
            }
          : {}),
      };
    });
    // Some podcasts give every episode the show's home page as its link; those episodes go by their audio instead.
    const count = new Map<string, number>();
    items.forEach((it) => count.set(it.url, (count.get(it.url) ?? 0) + 1));
    for (const it of items) if (it.audio && (count.get(it.url) ?? 0) > 1) it.url = it.audio;
    return { title: strip(text(channel.querySelector("title"))), site: abs(text(channel.querySelector("link"))), items };
  }
  const feed = doc.querySelector("feed");
  if (feed) {
    const linkOf = (el: Element) => {
      const links = Array.from(el.querySelectorAll("link"));
      const alt = links.find((l) => (l.getAttribute("rel") ?? "alternate") === "alternate") ?? links[0];
      return abs(alt?.getAttribute("href") ?? "");
    };
    const items = Array.from(doc.querySelectorAll("entry")).map((e) => {
      const url = linkOf(e);
      const video = text(e.getElementsByTagName("yt:videoId")[0]) || youTubeId(url);
      // YouTube puts a video's text in media:description.
      const about = text(e.getElementsByTagName("media:description")[0]);
      return {
        title: strip(text(e.querySelector("title"))) || "Untitled",
        url,
        published: text(e.querySelector("published")) || text(e.querySelector("updated")) || undefined,
        summary: summaryOf(strip(text(e.querySelector("title"))), strip(text(e.querySelector("summary")) || text(e.querySelector("content"))) || about.replace(/\s+/g, " ").trim()),
        image: video ? `https://i.ytimg.com/vi/${video}/hqdefault.jpg` : imageOf(e, text(e.querySelector("content")) || text(e.querySelector("summary")), abs),
        ...(video ? { video, description: about.slice(0, 2000) || undefined } : {}),
      };
    });
    return { title: strip(text(feed.querySelector("title"))), site: linkOf(feed), items };
  }
  return null;
}

const recent = new Map<string, { at: number; feed: Parsed & { url: string } }>();

/** Load a feed. A web page address works too: its advertised feed is used. Kept for ten minutes. */
export async function loadFeed(url: string, { fresh = false } = {}): Promise<Parsed & { url: string }> {
  const hit = recent.get(url);
  if (hit && !fresh && Date.now() - hit.at < 10 * 60_000) return hit.feed;
  const feed = await fetchFeed(url);
  recent.set(url, { at: Date.now(), feed });
  if (recent.size > 200) recent.delete(recent.keys().next().value!);
  return feed;
}

/**
 * A YouTube channel's feed lists Shorts and live streams along with its videos. Each channel also has an
 * uploads list of full-length videos only (its id is the channel's with "UC" swapped for "UULF"), so
 * that's read instead. The channel's own address is still the one kept.
 */
function longFormOnly(url: string): string | null {
  try {
    const u = new URL(url);
    const channel = u.searchParams.get("channel_id");
    if (!u.hostname.endsWith("youtube.com") || !u.pathname.startsWith("/feeds/videos.xml") || !channel?.startsWith("UC")) return null;
    return `https://www.youtube.com/feeds/videos.xml?playlist_id=UULF${channel.slice(2)}`;
  } catch {
    return null;
  }
}

async function fetchFeed(url: string): Promise<Parsed & { url: string }> {
  const feed = await findFeed(url);
  const long = longFormOnly(feed.url);
  if (long) {
    const res = await get(long).catch(() => null);
    const parsed = res ? parse(res.body, res.url) : null;
    // The uploads list is titled "Videos"; the channel's name is its author.
    const channel = res?.body.match(/<author>\s*<name>([^<]+)<\/name>/)?.[1];
    if (parsed) return { ...parsed, title: channel ? strip(channel) : feed.title, site: feed.site, url: feed.url };
  }
  // Anything left that's a Short goes too.
  return { ...feed, items: feed.items.filter((it) => !/youtube\.com\/shorts\//.test(it.url)) };
}

async function findFeed(url: string): Promise<Parsed & { url: string }> {
  const first = await get(url);
  const direct = parse(first.body, first.url);
  if (direct) return { ...direct, url: first.url };

  const { document } = parseHTML(first.body);
  const link = document.querySelector(
    'link[rel="alternate"][type="application/rss+xml"], link[rel="alternate"][type="application/atom+xml"], link[rel="alternate"][type="application/feed+json"]',
  );
  const href = link?.getAttribute("href");
  if (!href) throw new Error("No feed found at that address.");
  const feedUrl = new URL(href, first.url).toString();
  const second = await get(feedUrl);
  const parsed = parse(second.body, second.url);
  if (!parsed) throw new Error("That feed couldn’t be read.");
  return { ...parsed, url: feedUrl };
}

/** The picture a page shares for itself (og:image), for posts whose feed gives none. */
export function shareImage(html: string, base: string): string | undefined {
  const { document } = parseHTML(html);
  const meta = (sel: string) => document.querySelector(sel)?.getAttribute("content") ?? undefined;
  const raw =
    meta('meta[property="og:image"]') ||
    meta('meta[property="og:image:url"]') ||
    meta('meta[name="twitter:image"]') ||
    meta('meta[name="twitter:image:src"]') ||
    document.querySelector('link[rel="image_src"]')?.getAttribute("href") ||
    undefined;
  if (!raw) return undefined;
  try {
    const url = new URL(raw, base).toString();
    return url.startsWith("http") ? url : undefined;
  } catch {
    return undefined;
  }
}
