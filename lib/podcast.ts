import "server-only";
import { newId, splitLong } from "./extract";
import { loadFeed } from "./feeds";
import type { Article, Block } from "./types";
import { sameUrl } from "./urls";

/** A podcast episode saved to the queue: the article plays it, with its show notes as the text. */
export async function podcastArticle(url: string, feedUrl: string): Promise<Article | null> {
  const feed = await loadFeed(feedUrl);
  const key = sameUrl(url);
  const item = feed.items.find((it) => sameUrl(it.url) === key);
  if (!item?.audio) return null;

  const blocks: Block[] = [];
  for (const para of (item.description || item.summary || "").split(/\n\s*\n/)) {
    const text = para.replace(/\s+/g, " ").trim();
    if (!text || /^https?:\/\/\S+$/.test(text)) continue;
    for (const part of splitLong(text)) blocks.push({ type: "p", text: part });
  }
  if (!blocks.length) blocks.push({ type: "p", text: `An episode of ${feed.title}.` });

  const wordCount = blocks.map((b) => b.text).join(" ").split(/\s+/).length;
  let domain = "podcast";
  try {
    domain = new URL(feed.site || feedUrl).hostname.replace(/^www\./, "");
  } catch {}
  return {
    id: newId(),
    url: item.url,
    title: item.title.slice(0, 300),
    site: feed.title || domain,
    domain,
    published: item.published,
    image: item.image,
    audio: item.audio,
    duration: item.duration,
    wordCount,
    minutes: item.duration ? Math.max(1, Math.round(item.duration / 60)) : Math.max(1, Math.round(wordCount / 230)),
    savedAt: new Date().toISOString(),
    blocks,
  };
}
