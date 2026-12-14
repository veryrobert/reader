import { isAuthed, unauthorized } from "@/lib/auth";
import { getArticle } from "@/lib/articles";
import { linksFor } from "@/lib/extract";
import { readText, save } from "@/lib/storage";
import type { Link } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

/** GET → { links: { [blockIndex]: Link[] } } for articles saved before links were kept. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthed(req))) return unauthorized();
  const { id } = await params;
  const article = await getArticle(id);
  if (!article) return Response.json({ error: "Not found" }, { status: 404 });

  const own: Record<number, Link[]> = {};
  article.blocks.forEach((b, i) => b.links?.length && (own[i] = b.links));
  if (Object.keys(own).length) return Response.json({ links: own });

  const path = `links/${id}.json`;
  const saved = await readText(path);
  if (saved) return Response.json(JSON.parse(saved));

  try {
    const body = { links: await linksFor(article) };
    await save(path, JSON.stringify(body), "application/json");
    return Response.json(body);
  } catch {
    return Response.json({ error: "Couldn't read the original again" }, { status: 502 });
  }
}
