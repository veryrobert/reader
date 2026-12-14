// Records the demo's audio with the real Google voices, so /demo needs no Google access.
// Run once after changing lib/demo/articles.json, then commit public/demo/audio.
//
//   gcloud auth application-default login   (once)
//   npm run demo:audio
//
// Costs a few cents at most: about 4,600 characters per voice.

import { mkdir, writeFile, access } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { GoogleAuth } from "google-auth-library";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "public/demo/audio");
const articles = JSON.parse(readFileSync(path.join(root, "lib/demo/articles.json"), "utf8"));

// Keep in step with DEMO_VOICES, DEFAULT_STYLE and SAMPLE_TEXT in lib/demo and lib/voices.
const VOICES = [
  { provider: "chirp", voice: "Charon" },
  { provider: "chirp", voice: "Kore" },
  { provider: "gemini", voice: "Kore" },
];
const STYLE =
  "Read this aloud as a calm, attentive narrator reading a long-form article to one listener. Natural pace, clear diction, no performance.";
const SAMPLE =
  "The river was low that summer, and the stones along the bank had turned pale in the sun. Nobody in the village could remember it looking quite like this.";

const language = process.env.TTS_LANGUAGE || "en-GB";
const project = process.env.GOOGLE_PROJECT_ID || "project-c13d02ac-5ebd-4102-9c6";
const geminiModel = process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-tts";

const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const token = await auth.getAccessToken();

async function synthesize(provider, voice, text) {
  const body =
    provider === "gemini"
      ? {
          input: { prompt: STYLE, text },
          voice: { languageCode: language, name: voice, modelName: geminiModel },
          audioConfig: { audioEncoding: "MP3" },
        }
      : {
          input: { text },
          voice: { languageCode: language, name: `${language}-Chirp3-HD-${voice}` },
          audioConfig: { audioEncoding: "MP3" },
        };
  const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "x-goog-user-project": project,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${provider}/${voice}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  return Buffer.from(json.audioContent, "base64");
}

const exists = (f) => access(f).then(() => true, () => false);
const files = [];

async function record(file, provider, voice, text) {
  const target = path.join(out, file);
  files.push(file);
  if (await exists(target)) return; // already recorded
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, await synthesize(provider, voice, text));
  process.stdout.write(".");
}

for (const { provider, voice } of VOICES) {
  console.log(`\n${provider} ${voice}`);
  await record(`samples/${provider}-${voice}.mp3`, provider, voice, SAMPLE);
  for (const a of articles) {
    for (const [i, b] of a.blocks.entries()) {
      if (b.type === "img" || !b.text) continue;
      await record(`${a.id}/${i}-${provider}-${voice}.mp3`, provider, voice, b.text);
    }
  }
}

await writeFile(path.join(out, "manifest.json"), JSON.stringify(files.sort(), null, 1));
console.log(`\nDone: ${files.length} recordings in public/demo/audio`);
