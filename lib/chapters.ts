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
function tidyHeading(h: string) {
  const t = h.replace(/\.\s*$/, "");
  if (/[a-z]/.test(t)) return t;
  return t.toLowerCase().replace(/\b([a-z])([a-z']*)/g, (w, a: string, rest: string) => (/^[ivxlc]+$/.test(w) ? w.toUpperCase() : a.toUpperCase() + rest));
}
