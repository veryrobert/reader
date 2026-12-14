// Splitting a paragraph into words, and estimating which word is being spoken.
// Google's Chirp 3 HD and Gemini voices don't report word timings, so the position is estimated
// from how far through the paragraph's audio we are, weighted by word length and the pauses
// that punctuation adds.

export type Token = { text: string; word: number; start: number }; // word = -1 for whitespace

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let word = 0;
  let pos = 0;
  for (const part of text.split(/(\s+)/)) {
    if (!part) continue;
    const isSpace = /^\s+$/.test(part);
    out.push({ text: part, word: isSpace ? -1 : word++, start: pos });
    pos += part.length;
  }
  return out;
}

/** Cumulative share of the paragraph's duration at the end of each word. */
export function wordTimeline(text: string): number[] {
  const words = text.split(/\s+/).filter(Boolean);
  const weights = words.map((w) => {
    let weight = w.replace(/[^\p{L}\p{N}]/gu, "").length + 1.5;
    if (/[.!?]["'”’)\]]*$/.test(w)) weight += 7;
    else if (/[,;:—–]["'”’)\]]*$/.test(w)) weight += 3.5;
    return weight;
  });
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let sum = 0;
  return weights.map((w) => (sum += w) / total);
}

export function wordAt(timeline: number[], fraction: number): number {
  for (let i = 0; i < timeline.length; i++) if (fraction < timeline[i]) return i;
  return timeline.length - 1;
}

/** Word index at a character offset (for the browser voice's boundary events). */
export function wordAtChar(text: string, charIndex: number): number {
  return text.slice(0, charIndex).split(/\s+/).filter(Boolean).length - (/\S$/.test(text.slice(0, charIndex)) ? 1 : 0);
}
