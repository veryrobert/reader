import type { Article, ArticleMeta, Provider, VoiceSettings } from "../types";
import { DEFAULT_STYLE } from "../voices";
import articles from "./articles.json";

// Sample articles for the public demo at /demo. Nothing is saved, and no Google calls are made:
// audio comes from recordings in public/demo/audio (made with `npm run demo:audio`),
// and the browser's own voice reads anything that hasn't been recorded.

export const DEMO_ARTICLES = articles as Article[];

export const DEMO_META: ArticleMeta[] = DEMO_ARTICLES.map(({ blocks: _b, ...meta }) => meta);

/** Voices recorded for the demo. Every other voice falls back to the browser. */
export const DEMO_VOICES: { provider: Provider; voice: string }[] = [
  { provider: "chirp", voice: "Charon" },
  { provider: "chirp", voice: "Kore" },
  { provider: "gemini", voice: "Kore" },
];

export const demoFile = (articleId: string, block: number, provider: Provider, voice: string) =>
  `${articleId}/${block}-${provider}-${voice}.mp3`;

export const demoSampleFile = (provider: Provider, voice: string) => `samples/${provider}-${voice}.mp3`;

let manifest: Promise<Set<string>> | null = null;

function recordings() {
  manifest ??= fetch("/demo/audio/manifest.json")
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => [])
    .then((list: string[]) => new Set(list));
  return manifest;
}

const usesDefaultStyle = (s: VoiceSettings) => s.provider !== "gemini" || s.style === DEFAULT_STYLE;

export async function demoAudioUrl(articleId: string, block: number, s: VoiceSettings) {
  const file = demoFile(articleId, block, s.provider, s.voice);
  return usesDefaultStyle(s) && (await recordings()).has(file) ? `/demo/audio/${file}` : null;
}

export async function demoSampleUrl(s: VoiceSettings) {
  const file = demoSampleFile(s.provider, s.voice);
  return usesDefaultStyle(s) && (await recordings()).has(file) ? `/demo/audio/${file}` : null;
}

export const isRecorded = (s: VoiceSettings) =>
  usesDefaultStyle(s) && DEMO_VOICES.some((v) => v.provider === s.provider && v.voice === s.voice);
