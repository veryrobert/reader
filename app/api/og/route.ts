import { isAuthed, unauthorized } from "@/lib/auth";
import { fetchPage } from "@/lib/extract";
import { shareImage } from "@/lib/feeds";

export const runtime = "nodejs";
export const maxDuration = 30;

// Kept in memory on a warm server, and by the phone for a month. Not written to storage: a write per
// post would use up the free plan's monthly allowance.
const known = new Map<string, string | null>();

/** GET /api/og?url=… → { image } — a page's own share picture. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  let url: URL;
  try {
    url = new URL(raw);
    if (!/^https?:$/.test(url.protocol)) throw new Error();
  } catch {
    return Response.json({ error: "That isn't a link." }, { status: 400 });
  }

  const key = url.toString();
  if (known.has(key)) return reply({ image: known.get(key) });

  try {
    const html = await fetchPage(key);
    const body = { image: shareImage(html, key) ?? null };
    known.set(key, body.image);
    if (known.size > 2000) known.delete(known.keys().next().value!);
    return reply(body);
  } catch {
    return Response.json({ image: null }, { status: 502 });
  }
}

const reply = (body: unknown) =>
  Response.json(body, { headers: { "cache-control": "private, max-age=2592000" } });
