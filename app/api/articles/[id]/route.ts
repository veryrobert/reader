import { gzipSync } from "node:zlib";
import { isAuthed, unauthorized } from "@/lib/auth";
import { deleteArticle, getArticle } from "@/lib/articles";
import { writeArticle } from "@/lib/state";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  if (!(await isAuthed(req))) return unauthorized();
  const { id } = await params;
  const article = await getArticle(id);
  if (!article) return Response.json({ error: "Not found" }, { status: 404 });
  const json = JSON.stringify(article);
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "private, max-age=31536000, immutable" };
  // A whole book can run to several megabytes, over what a function may send; text squeezes small.
  // (On Vercel only: a local server compresses responses itself, and would do it twice.)
  if (process.env.VERCEL && Buffer.byteLength(json) > 3_000_000 && /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "")) {
    return new Response(gzipSync(json), { headers: { ...headers, "content-encoding": "gzip", vary: "accept-encoding" } });
  }
  return new Response(json, { headers });
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!(await isAuthed(req))) return unauthorized();
  const { id } = await params;
  await Promise.all([deleteArticle(id), writeArticle(id, null)]);
  return new Response(null, { status: 204 });
}
