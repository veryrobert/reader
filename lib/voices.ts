import type { Provider, VoiceSettings } from "./types";

// The same 30 voice names exist for Chirp 3 HD and Gemini TTS. `feel` is Google's own one-word description.
export const VOICES: { name: string; tone: "f" | "m"; feel: string }[] = [
  { name: "Achernar", tone: "f", feel: "Soft" },
  { name: "Achird", tone: "m", feel: "Friendly" },
  { name: "Algenib", tone: "m", feel: "Gravelly" },
  { name: "Algieba", tone: "m", feel: "Smooth" },
  { name: "Alnilam", tone: "m", feel: "Firm" },
  { name: "Aoede", tone: "f", feel: "Breezy" },
  { name: "Autonoe", tone: "f", feel: "Bright" },
  { name: "Callirrhoe", tone: "f", feel: "Easy-going" },
  { name: "Charon", tone: "m", feel: "Informative" },
  { name: "Despina", tone: "f", feel: "Smooth" },
  { name: "Enceladus", tone: "m", feel: "Breathy" },
  { name: "Erinome", tone: "f", feel: "Clear" },
  { name: "Fenrir", tone: "m", feel: "Excitable" },
  { name: "Gacrux", tone: "f", feel: "Mature" },
  { name: "Iapetus", tone: "m", feel: "Clear" },
  { name: "Kore", tone: "f", feel: "Firm" },
  { name: "Laomedeia", tone: "f", feel: "Upbeat" },
  { name: "Leda", tone: "f", feel: "Youthful" },
  { name: "Orus", tone: "m", feel: "Firm" },
  { name: "Pulcherrima", tone: "f", feel: "Forward" },
  { name: "Puck", tone: "m", feel: "Upbeat" },
  { name: "Rasalgethi", tone: "m", feel: "Informative" },
  { name: "Sadachbia", tone: "m", feel: "Lively" },
  { name: "Sadaltager", tone: "m", feel: "Knowledgeable" },
  { name: "Schedar", tone: "m", feel: "Even" },
  { name: "Sulafat", tone: "f", feel: "Warm" },
  { name: "Umbriel", tone: "m", feel: "Easy-going" },
  { name: "Vindemiatrix", tone: "f", feel: "Gentle" },
  { name: "Zephyr", tone: "f", feel: "Bright" },
  { name: "Zubenelgenubi", tone: "m", feel: "Casual" },
];

export const PROVIDERS: Record<Provider, { label: string; note: string }> = {
  chirp: {
    label: "Chirp 3 HD",
    note: "Fast and steady. Priced per character, with a monthly free allowance.",
  },
  gemini: {
    label: "Gemini",
    note: "Follows a written direction for tone and pace. Slower to generate.",
  },
  elevenlabs: {
    label: "ElevenLabs",
    note: "For comparing. Uses only ElevenLabs' free monthly allowance, about 10 minutes, and stops when it runs out.",
  },
};

/** Parse a provider from a query string; Chirp unless another is named. */
export const providerOf = (value: string | null): Provider =>
  value === "gemini" || value === "elevenlabs" ? value : "chirp";

export const DEFAULT_STYLE =
  "Read this aloud as a calm, attentive narrator reading a long-form article to one listener. Natural pace, clear diction, no performance.";

export const DEFAULT_SETTINGS: VoiceSettings = {
  provider: "chirp",
  voice: "Charon",
  speed: 1,
  style: DEFAULT_STYLE,
  autoplay: true,
  alternate: true,
};

/** The voice that takes every other article: one of the other kind, so the change is plain to hear. */
export function partnerVoice(name: string): string {
  const tone = VOICES.find((v) => v.name === name)?.tone;
  return tone === "f" ? (name === "Charon" ? "Orus" : "Charon") : name === "Kore" ? "Sulafat" : "Kore";
}

export const SPEEDS = [0.9, 1, 1.15, 1.3, 1.5, 1.75];

export const SAMPLE_TEXT =
  "The river was low that summer, and the stones along the bank had turned pale in the sun. Nobody in the village could remember it looking quite like this.";
