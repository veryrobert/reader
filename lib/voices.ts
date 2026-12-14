import type { Provider, VoiceSettings } from "./types";

// The same 30 voice names exist for Chirp 3 HD and Gemini TTS.
export const VOICES: { name: string; tone: "f" | "m" }[] = [
  { name: "Achernar", tone: "f" },
  { name: "Achird", tone: "m" },
  { name: "Algenib", tone: "m" },
  { name: "Algieba", tone: "m" },
  { name: "Alnilam", tone: "m" },
  { name: "Aoede", tone: "f" },
  { name: "Autonoe", tone: "f" },
  { name: "Callirrhoe", tone: "f" },
  { name: "Charon", tone: "m" },
  { name: "Despina", tone: "f" },
  { name: "Enceladus", tone: "m" },
  { name: "Erinome", tone: "f" },
  { name: "Fenrir", tone: "m" },
  { name: "Gacrux", tone: "f" },
  { name: "Iapetus", tone: "m" },
  { name: "Kore", tone: "f" },
  { name: "Laomedeia", tone: "f" },
  { name: "Leda", tone: "f" },
  { name: "Orus", tone: "m" },
  { name: "Pulcherrima", tone: "f" },
  { name: "Puck", tone: "m" },
  { name: "Rasalgethi", tone: "m" },
  { name: "Sadachbia", tone: "m" },
  { name: "Sadaltager", tone: "m" },
  { name: "Schedar", tone: "m" },
  { name: "Sulafat", tone: "f" },
  { name: "Umbriel", tone: "m" },
  { name: "Vindemiatrix", tone: "f" },
  { name: "Zephyr", tone: "f" },
  { name: "Zubenelgenubi", tone: "m" },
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
};

export const DEFAULT_STYLE =
  "Read this aloud as a calm, attentive narrator reading a long-form article to one listener. Natural pace, clear diction, no performance.";

export const DEFAULT_SETTINGS: VoiceSettings = {
  provider: "chirp",
  voice: "Charon",
  speed: 1,
  style: DEFAULT_STYLE,
  autoplay: true,
};

export const SPEEDS = [0.9, 1, 1.15, 1.3, 1.5, 1.75];

export const SAMPLE_TEXT =
  "The river was low that summer, and the stones along the bank had turned pale in the sun. Nobody in the village could remember it looking quite like this.";
