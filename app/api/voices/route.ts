import { isAuthed, unauthorized } from "@/lib/auth";
import { elevenConfigured, elevenCredits, elevenVoices } from "@/lib/eleven";

export const runtime = "nodejs";

/** GET → { voices: [{ id, name, feel }], left, limit } for ElevenLabs, or { error } if it isn't set up. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  if (!elevenConfigured()) {
    return Response.json({ error: "Add an ElevenLabs API key to Vercel (ELEVENLABS_API_KEY) to try these voices." }, { status: 503 });
  }
  try {
    const [voices, credits] = await Promise.all([elevenVoices(), elevenCredits().catch(() => null)]);
    return Response.json({ voices: voices.map(({ preview: _p, ...v }) => v), ...(credits ?? {}) }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't reach ElevenLabs" }, { status: 502 });
  }
}
