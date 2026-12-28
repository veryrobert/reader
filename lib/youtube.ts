import "server-only";
import { newId, splitLong } from "./extract";
import { loadFeed, youTubeId } from "./feeds";
import type { Article, Block } from "./types";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

/**
 * A YouTube link saved to the queue: it plays in the article, with the video's description as its text.
 * YouTube asks servers to sign in before showing a watch page, so the details come from its oEmbed
 * endpoint, and the description from the channel's feed (which has the latest few videos) or, failing
 * that, the watch page when it does load.
 */
export async function youTubeArticle(url: string): Promise<Article | null> {
  const video = youTubeId(url);
  if (!video) return null;
  const watch = `https://www.youtube.com/watch?v=${video}`;

  const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "That video can’t be embedded." : "Couldn’t find that video.");
  const info = (await res.json()) as { title?: string; author_name?: string; author_url?: string; thumbnail_url?: string };

  let description = "";
  let published: string | undefined;
  if (info.author_url) {
    try {
      const feed = await loadFeed(info.author_url);
      const item = feed.items.find((it) => it.video === video);
      description = item?.description ?? "";
      published = item?.published;
    } catch {}
  }
  if (!description) {
    try {
      const html = await fetch(watch, { headers: { "user-agent": UA, "accept-language": "en" }, signal: AbortSignal.timeout(10_000) }).then((r) => r.text());
      const raw = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/)?.[1];
      if (raw) description = JSON.parse(`"${raw}"`) as string;
    } catch {}
  }

  const blocks: Block[] = [];
  for (const para of description.split(/\n\s*\n/)) {
    const text = para.replace(/\s+/g, " ").trim();
    // Leave out lines that are only links, hashtags or timestamps.
    if (!text || /^(https?:\/\/\S+|#\S+(\s+#\S+)*)$/.test(text)) continue;
    for (const part of splitLong(text)) blocks.push({ type: "p", text: part });
  }
  if (!blocks.length) blocks.push({ type: "p", text: `A video from ${info.author_name ?? "YouTube"}.` });

  const wordCount = blocks.map((b) => b.text).join(" ").split(/\s+/).length;
  return {
    id: newId(),
    url: watch,
    title: (info.title ?? "YouTube video").slice(0, 300),
    site: info.author_name ?? "YouTube",
    domain: "youtube.com",
    author: info.author_name,
    published,
    image: `https://i.ytimg.com/vi/${video}/hqdefault.jpg`,
    favicon: "https://www.youtube.com/favicon.ico",
    video,
    wordCount,
    minutes: Math.max(1, Math.round(wordCount / 230)),
    savedAt: new Date().toISOString(),
    blocks,
  };
}
