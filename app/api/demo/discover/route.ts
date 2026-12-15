import { pick } from "@/lib/discover";
import { DEMO_ARTICLES } from "@/lib/demo";
import { DEMO_FEEDS } from "@/lib/demo/feeds";
import { sameUrl } from "@/lib/urls";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Discover for the demo: the same ranking, against the sample articles. Public, read-only, cached. */
export async function GET() {
  const taste = DEMO_ARTICLES.map((a) => ({
    article: a,
    weight: 1,
    text: [a.title, a.title, ...a.blocks.slice(0, 6).map((b) => b.text ?? "")].join(" "),
  }));
  const picks = await pick({
    taste,
    feedUrls: DEMO_FEEDS.map((f) => f.url),
    exclude: new Set(DEMO_ARTICLES.map((a) => sameUrl(a.url))),
  });
  return Response.json(
    { builtAt: new Date().toISOString(), picks, basedOn: taste.length },
    { headers: { "cache-control": "public, s-maxage=21600, stale-while-revalidate=86400" } },
  );
}
