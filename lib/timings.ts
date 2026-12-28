// Exact word timings for a paragraph's audio, from Google Speech-to-Text.
// The voices don't report when each word is spoken, so the audio is transcribed once with word times,
// and the transcript is lined up with the paragraph's own words.

import { splitMp3 } from "./mp3";
import { googleRequest } from "./tts";

type Heard = { word: string; start: number; end: number };

const ENDPOINT = "https://speech.googleapis.com/v1p1beta1/speech:recognize";
const seconds = (d?: string) => (d ? parseFloat(d) : 0);
const norm = (w: string) => w.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

async function transcribe(mp3: Buffer, language: string): Promise<Heard[]> {
  const google = await googleRequest();
  if (!google) throw new Error("No Google sign-in for Speech-to-Text");
  const heard: Heard[] = [];
  // Inline audio is limited to about a minute, so long paragraphs go in pieces.
  for (const piece of splitMp3(mp3, 50)) {
    const res = await fetch(ENDPOINT + google.query, {
      signal: AbortSignal.timeout(45_000),
      method: "POST",
      headers: google.headers,
      body: JSON.stringify({
        config: {
          encoding: "MP3",
          sampleRateHertz: piece.rate,
          languageCode: language,
          enableWordTimeOffsets: true,
          model: "latest_long",
        },
        audio: { content: piece.data.toString("base64") },
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      let message = detail.slice(0, 300);
      try {
        message = (JSON.parse(detail) as { error?: { message?: string } }).error?.message ?? message;
      } catch {}
      throw new Error(`Speech-to-Text ${res.status}: ${message.split(/ Enable it by visiting| If you enabled/)[0]}`);
    }
    const json = (await res.json()) as {
      results?: { alternatives?: { words?: { word: string; startTime?: string; endTime?: string }[] }[] }[];
    };
    for (const r of json.results ?? []) {
      for (const w of r.alternatives?.[0]?.words ?? []) {
        heard.push({ word: w.word, start: piece.offset + seconds(w.startTime), end: piece.offset + seconds(w.endTime) });
      }
    }
  }
  return heard;
}

/** Start time of each word in `text` (split on spaces), lined up with what was heard. */
export function lineUp(text: string, heard: Heard[], duration?: number): number[] | null {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length || !heard.length) return null;
  const a = words.map(norm);
  const b = heard.map((h) => norm(h.word));
  const n = a.length;
  const m = b.length;

  // Edit-distance alignment: same word costs nothing, a different word 1, a skipped word 1.
  const cost = Array.from({ length: n + 1 }, (_, i) => {
    const row = new Uint32Array(m + 1);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= m; j++) cost[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = a[i - 1] === b[j - 1] || (a[i - 1].length > 3 && b[j - 1].startsWith(a[i - 1].slice(0, 4)));
      cost[i][j] = Math.min(cost[i - 1][j - 1] + (same ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
    }
  }
  const starts: (number | null)[] = new Array(n).fill(null);
  const ends: (number | null)[] = new Array(n).fill(null);
  for (let i = n, j = m; i > 0 && j > 0; ) {
    const same = a[i - 1] === b[j - 1] || (a[i - 1].length > 3 && b[j - 1].startsWith(a[i - 1].slice(0, 4)));
    if (cost[i][j] === cost[i - 1][j - 1] + (same ? 0 : 1)) {
      starts[i - 1] = heard[j - 1].start;
      ends[i - 1] = heard[j - 1].end;
      i--;
      j--;
    } else if (cost[i][j] === cost[i - 1][j] + 1) i--;
    else j--;
  }

  // Words that weren't heard as such (numbers read out, names) share the time around them by length.
  const out = new Array<number>(n);
  let i = 0;
  while (i < n) {
    if (starts[i] !== null) {
      out[i] = starts[i]!;
      i++;
      continue;
    }
    let k = i;
    while (k < n && starts[k] === null) k++;
    const from = i > 0 ? (ends[i - 1] ?? out[i - 1]) : heard[0].start;
    const to = k < n ? starts[k]! : (duration ?? heard[heard.length - 1].end);
    const weights = a.slice(i, k).map((w) => w.length + 1.5);
    const total = weights.reduce((x, y) => x + y, 0);
    let t = from;
    for (let x = i; x < k; x++) {
      out[x] = t;
      t += ((to - from) * weights[x - i]) / total;
    }
    i = k;
  }
  // Keep times in order.
  for (let x = 1; x < n; x++) if (out[x] < out[x - 1]) out[x] = out[x - 1];
  return out;
}

export async function wordTimings(mp3: Buffer, text: string): Promise<number[] | null> {
  const language = process.env.TTS_LANGUAGE || "en-GB";
  const heard = await transcribe(mp3, language);
  return lineUp(text, heard);
}
