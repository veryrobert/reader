import { isAuthed, unauthorized } from "@/lib/auth";
import { bucket, gcsRead } from "@/lib/gcs";

export const runtime = "nodejs";

/**
 * GET /api/audio/audio/{article}/{key}.mp3 — a paragraph's audio from Cloud Storage, in the pieces Safari
 * asks for (byte ranges). The file never changes, so the browser keeps it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!(await isAuthed(req))) return unauthorized();
  const { path } = await params;
  const pathname = path.map(decodeURIComponent).join("/");
  if (!bucket() || !/^(audio|samples)\/[\w/-]+\.mp3$/.test(pathname)) return new Response("Not found", { status: 404 });
  const res = await gcsRead(pathname, req.headers.get("range"));
  if (!res.ok && res.status !== 206) return new Response("Not found", { status: res.status === 404 ? 404 : 502 });
  const headers = new Headers({
    "content-type": "audio/mpeg",
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=31536000, immutable",
  });
  for (const h of ["content-length", "content-range", "etag"]) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers });
}
