import { isAuthed, unauthorized } from "@/lib/auth";
import { extract } from "@/lib/extract";
import { listArticles, saveArticle } from "@/lib/articles";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  return Response.json(await listArticles());
}

/** Save a link. Body: { url, html? }. The Shortcut can also send plain text containing a URL. */
export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();

  let url = "";
  let html: string | undefined;
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as { url?: string; html?: string };
    url = body.url ?? "";
    html = body.html;
  } else {
    const text = await req.text();
    url = text.match(/https?:\/\/\S+/)?.[0] ?? "";
  }

  try {
    url = new URL(url.trim()).toString();
  } catch {
    return Response.json({ error: "That isn't a link." }, { status: 400 });
  }

  try {
    const article = await extract(url, html);
    if (!article.blocks.length) {
      return Response.json({ error: "Couldn't find an article on that page." }, { status: 422 });
    }
    await saveArticle(article);
    const { blocks: _b, ...meta } = article;
    return Response.json(meta, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't save that page.";
    return Response.json({ error: message }, { status: 502 });
  }
}
