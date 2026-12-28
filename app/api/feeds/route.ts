import { isAuthed, unauthorized } from "@/lib/auth";
import { loadFeed } from "@/lib/feeds";
import { addFeed, readFeeds, removeFeed, writeFeedOrder } from "@/lib/state";
import type { FeedItem } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Your feeds and their latest items, newest first. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const feeds = await readFeeds();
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
    const feeds = await addFeed({ url: feed.url, title: feed.title || site || feed.url, site, addedAt: new Date().toISOString() });
    // Send the new feed's posts back straight away, so they show without a second request.
    const title = feed.title || site || feed.url;
    const items = feed.items
      .slice(0, 30)
      .filter((it) => it.url)
      .map((it) => ({ ...it, feed: feed.url, feedTitle: title }));
    return Response.json({ feeds, items });
  } catch (err) {
    // A network failure ("fetch failed") means nothing to anyone: say what happened instead.
    const msg = err instanceof Error ? err.message : "";
    const plain = !msg || /fetch failed|ENOTFOUND|ECONNREFUSED|TimeoutError|aborted/i.test(msg) ? "That site couldn’t be reached." : msg;
    return Response.json({ error: plain }, { status: 422 });
  }
}

export async function DELETE(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const url = new URL(req.url).searchParams.get("url");
  const feeds = url ? await removeFeed(url) : await readFeeds();
  return Response.json({ feeds });
}

/** Body: { order: [feed url, …] } — the order you dragged your feeds into. */
export async function PUT(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const body = (await req.json().catch(() => null)) as { order?: unknown } | null;
  if (!Array.isArray(body?.order)) return Response.json({ error: "Missing order" }, { status: 400 });
  await writeFeedOrder(body.order.filter((u): u is string => typeof u === "string"));
  return Response.json({ ok: true });
}
