import "server-only";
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
      headers: { "user-agent": UA, accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8" },
      redirect: "follow",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`The feed returned ${res.status}`);
    return { body: await res.text(), url: res.url || url };
  } finally {
    clearTimeout(t);
  }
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
    const items = Array.from(doc.querySelectorAll("item")).map((it) => ({
      title: strip(text(it.querySelector("title"))) || "Untitled",
      url: abs(text(it.querySelector("link")) || text(it.querySelector("guid"))),
      published: text(it.querySelector("pubDate")) || text(it.getElementsByTagName("dc:date")[0]) || undefined,
      summary: strip(text(it.querySelector("description"))).slice(0, 220) || undefined,
    }));
    return { title: strip(text(channel.querySelector("title"))), site: abs(text(channel.querySelector("link"))), items };
  }
  const feed = doc.querySelector("feed");
  if (feed) {
    const linkOf = (el: Element) => {
      const links = Array.from(el.querySelectorAll("link"));
      const alt = links.find((l) => (l.getAttribute("rel") ?? "alternate") === "alternate") ?? links[0];
      return abs(alt?.getAttribute("href") ?? "");
    };
    const items = Array.from(doc.querySelectorAll("entry")).map((e) => ({
      title: strip(text(e.querySelector("title"))) || "Untitled",
      url: linkOf(e),
      published: text(e.querySelector("published")) || text(e.querySelector("updated")) || undefined,
      summary: strip(text(e.querySelector("summary")) || text(e.querySelector("content"))).slice(0, 220) || undefined,
    }));
    return { title: strip(text(feed.querySelector("title"))), site: linkOf(feed), items };
  }
  return null;
}

/** Load a feed. A web page address works too: its advertised feed is used. */
export async function loadFeed(url: string): Promise<Parsed & { url: string }> {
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
  if (!parsed) throw new Error("That feed couldn't be read.");
  return { ...parsed, url: feedUrl };
}
