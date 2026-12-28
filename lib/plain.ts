// What a person sees when something goes wrong: our own plain messages pass through; anything technical
// (a service's error, a missing key, a stack of jargon) becomes one plain sentence.

const OURS = /^(Couldn’t|Couldn't|That |This |There’s|There's|No |Not with|Nothing|The site|The demo|Search isn’t|Adding|Saving|Reader )/;
const TECHNICAL = /google|gcloud|tts|api[ _]?key|eleven ?labs|blob|token|json|fetch|timeout|abort|status \d|\b[45]\d\d\b|undefined|null|error:/i;

export function plainError(message: string | undefined, fallback = "Couldn’t make the audio. Try again in a moment."): string {
  const m = (message ?? "").trim();
  if (!m || TECHNICAL.test(m) || !OURS.test(m)) return fallback;
  return m;
}
