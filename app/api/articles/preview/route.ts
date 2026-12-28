import { createHash } from "node:crypto";
import { isAuthed, unauthorized } from "@/lib/auth";
import { extract } from "@/lib/extract";
import { podcastArticle } from "@/lib/podcast";
import { youTubeArticle } from "@/lib/youtube";
import { hackerNewsArticle } from "@/lib/hn";
import type { Article } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const recent = new Map<string, { at: number; article: Article }>();

/**
 * GET /api/articles/preview?url=…[&feed=…] — an article to read before deciding to keep it. Nothing is
 * saved; its id starts "preview-", which nothing else will accept. Kept on a warm server for an hour.
 */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const q = new URL(req.url).searchParams;
  let url: string;
  try {
    url = new URL(q.get("url") ?? "").toString();
  } catch {
    return Response.json({ error: "That isn't a link." }, { status: 400 });
  }
  const hit = recent.get(url);
  if (hit && Date.now() - hit.at < 3_600_000) return Response.json(hit.article);
  try {
    const feed = q.get("feed");
    const made = (feed ? await podcastArticle(url, feed).catch(() => null) : null) ?? (await youTubeArticle(url)) ?? (await hackerNewsArticle(url)) ?? (await extract(url));
    if (!made.blocks.length) return Response.json({ error: "Couldn't find an article on that page." }, { status: 422 });
    const article = { ...made, id: `preview-${createHash("sha256").update(url).digest("hex").slice(0, 12)}` };
    recent.set(url, { at: Date.now(), article });
    if (recent.size > 50) recent.delete(recent.keys().next().value!);
    return Response.json(article);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't open that page." }, { status: 422 });
  }
}
