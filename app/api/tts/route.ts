import { createHash } from "node:crypto";
import { isAuthed, unauthorized } from "@/lib/auth";
import { getArticle } from "@/lib/articles";
import { find, save } from "@/lib/storage";
import { modelFor, synthesize } from "@/lib/tts";
import { VOICES } from "@/lib/voices";
import type { Provider } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const SAMPLE =
  "The river was low that summer, and the stones along the bank had turned pale in the sun. Nobody in the village could remember it looking quite like this.";

/**
 * GET /api/tts?id=ARTICLE&block=INDEX&provider=chirp|gemini&voice=NAME&style=TEXT
 * Returns { url } for an MP3 of that block. Audio is generated once and cached.
 */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();

  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  const index = Number(q.get("block"));
  const provider = (q.get("provider") === "gemini" ? "gemini" : "chirp") as Provider;
  const voice = q.get("voice") ?? "Charon";
  const style = provider === "gemini" ? (q.get("style") ?? "").slice(0, 1200) : "";

  if (!VOICES.some((v) => v.name === voice)) {
    return Response.json({ error: "Unknown voice" }, { status: 400 });
  }

  let text: string;
  let folder: string;
  if (q.get("sample")) {
    text = SAMPLE;
    folder = "samples";
  } else {
    const article = await getArticle(id);
    const block = article?.blocks[index];
    if (!article || !block || block.type === "img" || !block.text) {
      return Response.json({ error: "Nothing to read there" }, { status: 404 });
    }
    text = block.text;
    folder = `audio/${id}`;
  }

  const key = createHash("sha256")
    .update([provider, modelFor(provider), voice, style, text].join("␟"))
    .digest("hex")
    .slice(0, 24);
  const pathname = `${folder}/${key}.mp3`;

  const cached = await find(pathname);
  if (cached) return Response.json({ url: cached.url, cached: true });

  try {
    const audio = await synthesize({ provider, voice, text, style });
    const stored = await save(pathname, audio, "audio/mpeg");
    return Response.json({ url: stored.url, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't generate audio";
    return Response.json({ error: message }, { status: 502 });
  }
}
