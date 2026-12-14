import { isAuthed, unauthorized } from "@/lib/auth";

export const runtime = "nodejs";

type FeedlyResult = { feedId?: string; title?: string; website?: string; description?: string; subscribers?: number };

/** GET /api/feeds/search?q=… → { results } — feeds matching a name, topic or site, from Feedly's public search. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return Response.json({ results: [] });
  try {
    const res = await fetch(`https://cloud.feedly.com/v3/search/feeds?query=${encodeURIComponent(q)}&count=20&locale=en`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const json = (await res.json()) as { results?: FeedlyResult[] };
    const results = (json.results ?? [])
      .map((r) => ({
        url: (r.feedId ?? "").replace(/^feed\//, ""),
        title: (r.title ?? "").trim(),
        website: r.website,
        description: r.description?.replace(/\s+/g, " ").trim().slice(0, 160),
        subscribers: r.subscribers ?? 0,
      }))
      // Feedly's own generated feeds need a Feedly account, so leave them out.
      .filter((r) => /^https?:\/\//.test(r.url) && r.title && !r.url.includes("feedproxy.feedly.com"))
      .slice(0, 12);
    return Response.json({ results }, { headers: { "cache-control": "private, max-age=3600" } });
  } catch {
    return Response.json({ results: [], error: "Search isn’t available just now." }, { status: 502 });
  }
}
