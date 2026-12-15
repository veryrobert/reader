import { loadFeed } from "@/lib/feeds";
import { DEMO_FEEDS } from "@/lib/demo/feeds";
import type { Feed, FeedItem } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

/** The demo's feeds and their latest posts. Public, read-only, and cached for an hour. */
export async function GET() {
  const results = await Promise.allSettled(DEMO_FEEDS.map((f) => loadFeed(f.url)));
  const feeds: Feed[] = DEMO_FEEDS.map((f, i) => {
    const r = results[i];
    let site: string | undefined;
    try {
      site = r.status === "fulfilled" && r.value.site ? new URL(r.value.site).hostname.replace(/^www\./, "") : undefined;
    } catch {}
    return { url: f.url, title: f.title, site, addedAt: "2026-12-01T00:00:00.000Z" };
  });
  const items: FeedItem[] = [];
  const errors: string[] = [];
  results.forEach((r, i) => {
    const feed = feeds[i];
    if (r.status === "rejected") return void errors.push(feed.title);
    r.value.items.slice(0, 15).forEach((it) => it.url && items.push({ ...it, feed: feed.url, feedTitle: feed.title }));
  });
  const time = (s?: string) => (s && !Number.isNaN(Date.parse(s)) ? Date.parse(s) : 0);
  items.sort((a, b) => time(b.published) - time(a.published));
  return Response.json({ feeds, items, errors }, { headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
}
