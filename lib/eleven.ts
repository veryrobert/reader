import "server-only";

// ElevenLabs, for trying its voices against Chirp. It only ever spends the monthly allowance on the
// account: before each paragraph the remaining credits are checked, and a paragraph that would go past
// them isn't made. Its audio comes with the time of every character, so words line up exactly, free.

const API = "https://api.elevenlabs.io";
export const ELEVEN_MODEL = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";

const key = () => process.env.ELEVENLABS_API_KEY;
export const elevenConfigured = () => Boolean(key());

async function call(path: string, init: RequestInit = {}) {
  const k = key();
  if (!k) throw new Error("ElevenLabs isn’t set up. Add ELEVENLABS_API_KEY in Vercel’s environment variables.");
  const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(45_000), ...init, headers: { "xi-api-key": k, "content-type": "application/json", ...init.headers } });
  if (!res.ok) {
    const text = await res.text();
    let message = text.slice(0, 200);
    try {
      const d = JSON.parse(text) as { detail?: { message?: string } | string };
      message = typeof d.detail === "string" ? d.detail : (d.detail?.message ?? message);
    } catch {}
    throw new Error(`ElevenLabs error ${res.status}: ${message}`);
  }
  return res;
}

export type ElevenVoice = { id: string; name: string; feel: string; preview?: string };

let voiceCache: { at: number; voices: ElevenVoice[] } | null = null;

/** The voices on the account: ElevenLabs' own default voices and any you've added. */
export async function elevenVoices(): Promise<ElevenVoice[]> {
  if (voiceCache && Date.now() - voiceCache.at < 10 * 60_000) return voiceCache.voices;
  const res = await call("/v2/voices?page_size=100&include_total_count=false");
  const json = (await res.json()) as {
    voices: { voice_id: string; name: string; labels?: Record<string, string>; description?: string; preview_url?: string }[];
  };
  const voices = json.voices.map((v) => {
    const l = v.labels ?? {};
    const feel = l.descriptive || l.description || l.use_case || l.accent || "Voice";
    return {
      id: v.voice_id,
      name: v.name.split(/\s+[-–—]\s+/)[0],
      feel: feel.replace(/[_-]/g, " ").replace(/^\w/, (c) => c.toUpperCase()),
      preview: v.preview_url,
    };
  });
  voiceCache = { at: Date.now(), voices };
  return voices;
}

let credits: { at: number; left: number; limit: number } | null = null;

/** Credits left this month: asked for at most every couple of minutes, and counted down here in between. */
export async function elevenCredits(): Promise<{ left: number; limit: number }> {
  if (credits && Date.now() - credits.at < 120_000) return credits;
  const res = await call("/v1/user/subscription");
  const s = (await res.json()) as { character_count: number; character_limit: number };
  credits = { at: Date.now(), left: Math.max(0, s.character_limit - s.character_count), limit: s.character_limit };
  return credits;
}

/** MP3 bytes and the start time of each word, for one paragraph. */
export async function elevenSynthesize(voiceId: string, text: string): Promise<{ audio: Buffer; starts: number[] | null }> {
  const { left } = await elevenCredits();
  // A margin, since paragraphs are made a few at a time and the count can lag behind.
  if (text.length > left - 1500) {
    throw new Error(`ElevenLabs' free allowance is used up for this month (${left} characters left). Switch back to Chirp.`);
  }
  if (credits) credits.left -= text.length; // spent, as far as the next check knows
  const res = await call(`/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    body: JSON.stringify({ text, model_id: ELEVEN_MODEL }),
  });
  const json = (await res.json()) as {
    audio_base64: string;
    alignment?: { characters: string[]; character_start_times_seconds: number[] } | null;
  };
  return { audio: Buffer.from(json.audio_base64, "base64"), starts: wordStarts(text, json.alignment) };
}

/** Each word's start, from the time of its first character. */
function wordStarts(text: string, a?: { characters: string[]; character_start_times_seconds: number[] } | null): number[] | null {
  if (!a?.characters?.length) return null;
  const joined = a.characters.join("");
  // The alignment is of the text as sent, so character positions match it.
  const offset = joined === text ? 0 : joined.indexOf(text.trim());
  if (offset < 0) return null;
  const starts: number[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  const lead = text.length - text.trimStart().length;
  while ((m = re.exec(text))) {
    const at = joined === text ? m.index : offset + m.index - lead;
    const t = a.character_start_times_seconds[at];
    if (t === undefined) return null;
    starts.push(Math.round(t * 1000) / 1000);
  }
  return starts;
}
