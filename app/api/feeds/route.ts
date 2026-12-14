import { isAuthed, unauthorized } from "@/lib/auth";
import { loadFeed } from "@/lib/feeds";
import { readState, setFeeds } from "@/lib/state";
import type { FeedItem } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Your feeds and their latest items, newest first. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const { feeds } = await readState();
  const results = await Promise.allSettled(feeds.map((f) => loadFeed(f.url)));
  const items: FeedItem[] = [];
  const errors: string[] = [];
  results.forEach((r, i) => {
    const feed = feeds[i];
    if (r.status === "rejected") return void errors.push(feed.title);
    r.value.items.slice(0, 30).forEach((it) => {
      if (it.url) items.push({ ...it, feed: feed.url, feedTitle: feed.title });
    });
  });
  const time = (s?: string) => (s && !Number.isNaN(Date.parse(s)) ? Date.parse(s) : 0);
  items.sort((a, b) => time(b.published) - time(a.published));
  return Response.json({ feeds, items: items.slice(0, 150), errors }, { headers: { "cache-control": "no-store" } });
}

/** Add a feed. Body: { url } — a feed address or a site's home page. */
export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const { url } = ((await req.json().catch(() => ({}))) ?? {}) as { url?: string };
  let target: string;
  try {
    target = new URL((url ?? "").trim()).toString();
  } catch {
    return Response.json({ error: "That isn't a link." }, { status: 400 });
  }
  try {
    const feed = await loadFeed(target);
    const site = feed.site ? new URL(feed.site).hostname.replace(/^www\./, "") : undefined;
    const feeds = await setFeeds((list) => [
      ...list.filter((f) => f.url !== feed.url),
      { url: feed.url, title: feed.title || site || feed.url, site, addedAt: new Date().toISOString() },
    ]);
    // Send the new feed's posts back straight away, so they show without a second request.
    const title = feed.title || site || feed.url;
    const items = feed.items
      .slice(0, 30)
      .filter((it) => it.url)
      .map((it) => ({ ...it, feed: feed.url, feedTitle: title }));
    return Response.json({ feeds, items });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't add that feed." }, { status: 422 });
  }
}

export async function DELETE(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const url = new URL(req.url).searchParams.get("url");
  const feeds = await setFeeds((list) => list.filter((f) => f.url !== url));
  return Response.json({ feeds });
}
