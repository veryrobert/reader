// Lines up a paragraph's words with its audio.
// Google's voices don't report word timings, so the audio is decoded and its pauses found.
// Pauses are matched to the punctuation they most likely belong to, which pins those words
// in place, and the words between are spread by length. Without this, the estimate drifts
// over a long paragraph because the voice pauses longer or shorter than a fixed guess.

const SR = 16000;
const FRAME = 0.01; // seconds
const MIN_GAP = 0.11; // seconds of quiet that count as a pause

const cache = new Map<string, Promise<number[] | null>>();

type Gap = { start: number; end: number; pos: number }; // pos: on the speech-only clock

/** Start time in seconds of each word, or null if the audio can't be read. */
export function alignWords(url: string, text: string): Promise<number[] | null> {
  const key = `${url}|${text.length}`;
  let p = cache.get(key);
  if (!p) {
    p = run(url, text).catch(() => null);
    cache.set(key, p);
  }
  return p;
}

async function run(url: string, text: string): Promise<number[] | null> {
  if (typeof window === "undefined" || !("OfflineAudioContext" in window)) return null;
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, SR);
  const audio = await ctx.decodeAudioData(buf);
  const data = audio.getChannelData(0);
  const span = edges(data, audio.sampleRate);
  if (span) spans.set(url, span);
  return align(data, audio.sampleRate, text);
}

const spans = new Map<string, { start: number; end: number }>();

/** When speech starts and stops in a paragraph's audio, once it has been read; the rest is silence. */
export function speechSpan(url: string): { start: number; end: number } | undefined {
  return spans.get(url);
}

function edges(data: Float32Array, rate: number): { start: number; end: number } | null {
  const size = Math.round(rate * FRAME);
  const n = Math.floor(data.length / size);
  if (n < 10) return null;
  const rms = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = f * size, end = i + size; i < end; i++) sum += data[i] * data[i];
    rms[f] = Math.sqrt(sum / size);
  }
  const loud = Array.from(rms).sort((a, b) => a - b)[Math.floor(n * 0.9)];
  if (!loud) return null;
  const threshold = loud * 0.05;
  let first = 0;
  while (first < n && rms[first] <= threshold) first++;
  let last = n - 1;
  while (last > first && rms[last] <= threshold) last--;
  if (last <= first) return null;
  return { start: first * FRAME, end: (last + 1) * FRAME };
}

export function align(data: Float32Array, rate: number, text: string): number[] | null {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return null;

  // Loudness per 10 ms frame.
  const size = Math.round(rate * FRAME);
  const n = Math.floor(data.length / size);
  if (n < 10) return null;
  const rms = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = f * size, end = i + size; i < end; i++) sum += data[i] * data[i];
    rms[f] = Math.sqrt(sum / size);
  }
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const loud = sorted[Math.floor(n * 0.9)];
  if (!loud) return null;
  const threshold = loud * 0.07;
  const voiced = Array.from(rms, (v) => v > threshold);

  const first = voiced.indexOf(true);
  const last = voiced.lastIndexOf(true);
  if (first < 0 || last <= first) return null;
  const start = first * FRAME;
  const end = (last + 1) * FRAME;

  // Pauses inside the speech, each placed on a clock that leaves pauses out.
  const gaps: Gap[] = [];
  let quiet = 0;
  let removed = 0;
  for (let f = first; f <= last; f++) {
    if (!voiced[f]) {
      quiet++;
      continue;
    }
    if (quiet * FRAME >= MIN_GAP) {
      const gs = (f - quiet) * FRAME;
      const ge = f * FRAME;
      gaps.push({ start: gs, end: ge, pos: gs - start - removed });
      removed += ge - gs;
    }
    quiet = 0;
  }
  const speech = end - start - removed;
  if (speech <= 0) return null;

  // Where each word would end if speech were spread evenly by word length.
  const weights = words.map((w) => w.replace(/[^\p{L}\p{N}]/gu, "").length + 1.5);
  const total = weights.reduce((a, b) => a + b, 0);
  const cum: number[] = [];
  weights.reduce((s, w, i) => (cum[i] = s + w), 0);

  // Words a pause is likely to follow.
  const marks: { word: number; strong: boolean; at: number }[] = [];
  words.forEach((w, i) => {
    if (i === words.length - 1) return;
    const strong = /[.!?]["'”’)\]]*$/.test(w);
    if (strong || /[,;:—–]["'”’)\]]*$/.test(w) || /^[—–]$/.test(words[i + 1])) {
      marks.push({ word: i, strong, at: (cum[i] / total) * speech });
    }
  });

  // Match pauses to punctuation in order, allowing either to go unmatched.
  const B = marks.length;
  const G = gaps.length;
  const skipMark = (m: (typeof marks)[number]) => (m.strong ? 0.35 : 0.12) * speech;
  const skipGap = (g: Gap) => Math.min(0.25, 0.04 + (g.end - g.start) * 0.3) * speech;
  const cost: number[][] = Array.from({ length: B + 1 }, () => new Array(G + 1).fill(Infinity));
  const move: number[][] = Array.from({ length: B + 1 }, () => new Array(G + 1).fill(0));
  cost[0][0] = 0;
  for (let b = 0; b <= B; b++) {
    for (let g = 0; g <= G; g++) {
      const c = cost[b][g];
      if (c === Infinity) continue;
      if (b < B && c + skipMark(marks[b]) < cost[b + 1][g]) {
        cost[b + 1][g] = c + skipMark(marks[b]);
        move[b + 1][g] = 1;
      }
      if (g < G && c + skipGap(gaps[g]) < cost[b][g + 1]) {
        cost[b][g + 1] = c + skipGap(gaps[g]);
        move[b][g + 1] = 2;
      }
      if (b < B && g < G) {
        const m = c + Math.abs(marks[b].at - gaps[g].pos);
        if (m < cost[b + 1][g + 1]) {
          cost[b + 1][g + 1] = m;
          move[b + 1][g + 1] = 3;
        }
      }
    }
  }
  const anchors: { word: number; pos: number }[] = []; // word that starts at pos
  for (let b = B, g = G; b > 0 || g > 0; ) {
    const mv = move[b][g];
    if (mv === 3) {
      anchors.push({ word: marks[b - 1].word + 1, pos: gaps[g - 1].pos });
      b--;
      g--;
    } else if (mv === 1) b--;
    else g--;
  }
  anchors.reverse();
  anchors.unshift({ word: 0, pos: 0 });
  anchors.push({ word: words.length, pos: speech });

  // Spread the words between anchors by length, then put the pauses back in.
  const starts = new Array<number>(words.length);
  for (let a = 0; a < anchors.length - 1; a++) {
    const from = anchors[a];
    const to = anchors[a + 1];
    const span = to.pos - from.pos;
    let w = 0;
    for (let i = from.word; i < to.word; i++) w += weights[i];
    let t = from.pos;
    for (let i = from.word; i < to.word; i++) {
      starts[i] = t;
      t += (weights[i] / (w || 1)) * span;
    }
  }
  return starts.map((p) => {
    let real = start + p;
    for (const g of gaps) if (g.pos <= p + 1e-6) real += g.end - g.start;
    return real;
  });
}

/** Index of the word being spoken at time t. */
export function wordAtTime(starts: number[], t: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  if (t < starts[0]) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
