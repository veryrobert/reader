import type { Block } from "./types";

export type Section = {
  start: number;
  end: number;
  title: string;
  words: number;
};

const count = (s: string) => (s.match(/\S+/g) ?? []).length;

/**
 * A book's text in chapters, for reading one at a time. A heading starts a new chapter once the one
 * before has some length, so a title page or a run of headings ("Book I", "Chapter I") stays together.
 */
export function bookSections(blocks: Block[]): Section[] {
  const out: Section[] = [];
  let cur: Section = { start: 0, end: 0, title: "", words: 0 };
  let heads: string[] = [];
  blocks.forEach((b, i) => {
    if (b.type === "h") {
      if (cur.words >= 300) {
        out.push({ ...cur, end: i });
        cur = { start: i, end: 0, title: "", words: 0 };
        heads = [];
      }
      heads.push(b.text);
      return;
    }
    if (!cur.title && heads.length) cur.title = heads.slice(-2).map(tidyHeading).join(" · ");
    cur.words += count(b.text ?? "");
  });
  out.push({ ...cur, end: blocks.length });
  // A short last stretch joins the chapter before it.
  if (out.length > 1 && out[out.length - 1].words < 120) {
    const last = out.pop()!;
    out[out.length - 1].end = last.end;
    out[out.length - 1].words += last.words;
  }
  return out;
}

export const blockWords = (b: Block) =>
  b.type === "img" ? 0 : count(b.text ?? "");

/** "CHAPTER II." → "Chapter II": capitals and a closing full stop tidied, Roman numerals kept. */
export function tidyHeading(h: string) {
  const t = h.replace(/\.\s*$/, "");
  if (/[a-z]/.test(t)) return t;
  return t.toLowerCase().replace(/\b([a-z])([a-z']*)/g, (w, a: string, rest: string) => (/^[ivxlc]+$/.test(w) ? w.toUpperCase() : a.toUpperCase() + rest));
}

const LABEL = /^(chapter|book|part|stave|canto|act|scene|letter|volume|section|essay)\b|^[IVXLC]+$|^\d+$/i;

/** A chapter's opening headings as a small label ("Chapter III") and a title ("The Wealth Equation"). */
export function opener(heads: string[]): { label?: string; title?: string } {
  const tidy = heads.map(tidyHeading).filter(Boolean);
  if (!tidy.length) return {};
  let [first, ...rest] = tidy;
  // "Chapter I. The Beginning" in one heading.
  const split = first.match(/^((?:chapter|book|part|stave|canto|letter)\s+[\w]+)[.:—–-]\s+(.+)$/i);
  if (split) [first, rest] = [split[1], [split[2], ...rest]];
  if (LABEL.test(first) && rest.length) return { label: first, title: rest.join(" · ") };
  return { title: [first, ...rest].join(" · ") };
}

/** "* * *", "⁂", "———": a break between scenes. */
export const isSceneBreak = (t: string) => t.length < 16 && /^[\s*·•.⁂~—–_-]+$/.test(t) && /[*·•⁂~—–_]/.test(t);
