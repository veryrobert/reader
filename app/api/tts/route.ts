import { isAuthed, unauthorized } from "@/lib/auth";
import { getArticle } from "@/lib/articles";
import { findAudio, save, saveAudio } from "@/lib/storage";
import { audioKey, synthesize } from "@/lib/tts";
import { SAMPLE_TEXT as SAMPLE, VOICES, providerOf } from "@/lib/voices";
import { elevenSynthesize, elevenVoices } from "@/lib/eleven";
import type { Provider } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;


/**
 * GET /api/tts?id=ARTICLE&block=INDEX&provider=chirp|gemini&voice=NAME&style=TEXT
 * Returns { url } for an MP3 of that block. Audio is generated once and cached.
 */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();

  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  const index = Number(q.get("block"));
  const provider: Provider = providerOf(q.get("provider"));
  const voice = q.get("voice") ?? "Charon";
  const style = provider === "gemini" ? (q.get("style") ?? "").slice(0, 1200) : "";

  if (provider === "elevenlabs") {
    if (!/^[A-Za-z0-9]{8,40}$/.test(voice)) return Response.json({ error: "Unknown voice" }, { status: 400 });
    // ElevenLabs' own preview of the voice, so trying voices spends no credits.
    if (q.get("sample")) {
      try {
        const v = (await elevenVoices()).find((x) => x.id === voice);
        return v?.preview ? Response.json({ url: v.preview }) : Response.json({ error: "No sample for that voice" }, { status: 404 });
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : "Couldn’t reach ElevenLabs" }, { status: 502 });
      }
    }
  } else if (!VOICES.some((v) => v.name === voice)) {
    return Response.json({ error: "Unknown voice" }, { status: 400 });
  }

  let text: string;
  let folder: string;
  if (q.get("sample")) {
    text = SAMPLE;
    folder = "samples";
  } else {
    const article = await getArticle(id);
    // Block -1 is the title, read before the first paragraph.
    const block = index === -1 && article ? { type: "h", text: article.title } : article?.blocks[index];
    if (!article || !block || block.type === "img" || block.type === "pre" || block.type === "table" || !block.text) {
      return Response.json({ error: "Nothing to read there" }, { status: 404 });
    }
    text = block.text;
    folder = `audio/${id}`;
  }

  const pathname = `${folder}/${audioKey(provider, voice, style, text)}.mp3`;

  const cached = await findAudio(pathname);
  if (cached) return Response.json({ url: cached.url, cached: true });

  try {
    if (provider === "elevenlabs") {
      const { audio, starts } = await elevenSynthesize(voice, text);
      const stored = await saveAudio(pathname, audio);
      // Its word times come with it; kept where the timings route looks.
      if (starts && folder.startsWith("audio/")) {
        await save(`timings/${id}/${audioKey(provider, voice, style, text)}.json`, JSON.stringify({ starts }), "application/json");
      }
      return Response.json({ url: stored.url, cached: false });
    }
    const audio = await synthesize({ provider, voice, text, style });
    const stored = await saveAudio(pathname, audio);
    return Response.json({ url: stored.url, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t generate audio";
    return Response.json({ error: message }, { status: 500 });
  }
}
