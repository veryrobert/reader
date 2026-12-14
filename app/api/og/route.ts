import { createHash } from "node:crypto";
import { isAuthed, unauthorized } from "@/lib/auth";
import { fetchPage } from "@/lib/extract";
import { shareImage } from "@/lib/feeds";
import { readText, save } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 30;

/** GET /api/og?url=… → { image } — a page's own share picture, looked up once and kept. */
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

  const path = `og/${createHash("sha256").update(url.toString()).digest("hex").slice(0, 24)}.json`;
  const saved = await readText(path);
  if (saved) return reply(JSON.parse(saved));

  try {
    const html = await fetchPage(url.toString());
    const body = { image: shareImage(html, url.toString()) ?? null };
    await save(path, JSON.stringify(body), "application/json");
    return reply(body);
  } catch {
    return Response.json({ image: null }, { status: 502 });
  }
}

const reply = (body: unknown) =>
  Response.json(body, { headers: { "cache-control": "private, max-age=604800" } });
