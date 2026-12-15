import { isAuthed, unauthorized } from "@/lib/auth";
import { getArticle } from "@/lib/articles";
import { exists, readLocal, readText, save } from "@/lib/storage";
import { audioKey } from "@/lib/tts";
import { wordTimings } from "@/lib/timings";
import type { Provider } from "@/lib/types";
import { providerOf } from "@/lib/voices";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/timings?id=ARTICLE&block=INDEX&provider=…&voice=…&style=…  (the same as /api/tts)
 * Returns { starts } — the start time in seconds of each word in that paragraph's audio —
 * worked out once with Speech-to-Text and then kept. The audio must already exist.
 */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();

  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  const index = Number(q.get("block"));
  const provider: Provider = providerOf(q.get("provider"));
  const voice = q.get("voice") ?? "Charon";
  const style = provider === "gemini" ? (q.get("style") ?? "").slice(0, 1200) : "";

  const article = await getArticle(id);
  const block = article?.blocks[index];
  if (!article || !block || block.type === "img" || !block.text) {
    return Response.json({ error: "Nothing to read there" }, { status: 404 });
  }

  const key = audioKey(provider, voice, style, block.text);
  const timingsPath = `timings/${id}/${key}.json`;
  const saved = await readText(timingsPath);
  if (saved) return json(JSON.parse(saved));

  // ElevenLabs' timings are saved with its audio; there's nothing to work out.
  if (provider === "elevenlabs") return Response.json({ error: "No timings yet" }, { status: 404 });
  const audio = await exists(`audio/${id}/${key}.mp3`);
  if (!audio) return Response.json({ error: "No audio yet" }, { status: 404 });

  try {
    const bytes = audio.url.startsWith("http")
      ? Buffer.from(await (await fetch(audio.url)).arrayBuffer())
      : await readLocal(audio.pathname);
    if (!bytes) return Response.json({ error: "Couldn't read the audio" }, { status: 500 });
    const starts = await wordTimings(bytes, block.text);
    if (!starts) return Response.json({ error: "Nothing heard" }, { status: 422 });
    const body = { starts: starts.map((t) => Math.round(t * 1000) / 1000) };
    await save(timingsPath, JSON.stringify(body), "application/json");
    return json(body);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't time the words";
    return Response.json({ error: message }, { status: 502 });
  }
}

const json = (body: unknown) =>
  Response.json(body, { headers: { "cache-control": "private, max-age=31536000, immutable" } });
