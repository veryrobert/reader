import { gzipSync } from "node:zlib";
import { isAuthed, unauthorized } from "@/lib/auth";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { refreshBook } from "@/lib/library/reparse";
import { PARSER } from "@/lib/library/sources";
import { deleteArticle, getArticleJson } from "@/lib/articles";
import { writeArticle } from "@/lib/state";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  if (!(await isAuthed(req))) return unauthorized();
  const { id } = await params;
  const json = await getArticleJson(id);
  if (!json) return Response.json({ error: "Not found" }, { status: 404 });
  // A book made by an older parser is parsed again after this answer, for next time.
  if (json.includes('"domain":"gutenberg.org"') && !json.includes(`"parser":${PARSER}`)) after(() => refreshBook(id));
  // Checked each time rather than kept for a year, so a re-saved article (a recording added) arrives.
  const etag = `"${createHash("sha1").update(json).digest("base64url").slice(0, 16)}"`;
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "private, no-cache", etag };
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
