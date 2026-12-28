import type { Block } from "./types";

export type Section = {
  start: number;
  end: number;
  title: string;
  words: number;
  heads?: string[]; // the headings it opens with, tidied, title-page lines left out
};

const count = (s: string) => (s.match(/\S+/g) ?? []).length;

const CHAPTERISH = /^(chapter|chap\.?|book|part|act|stave|canto|letter|federalist|scene)\b|^[IVXLC]+\.?$|^[IVXLC]+\.\s/i;
const PARTISH = /^(part|book|volume|vol\.|act)\s+[\w]+/i;
const plainKey = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Lines from a title page that aren't a chapter's name: the book's title or author, "by…", "Translated…". */
function titlePageLine(h: string, meta?: { title?: string; author?: string }) {
  const k = plainKey(h);
  if (!k || /^\[[^\]]*\]$/.test(h.trim())) return true; // "[1867 Edition]"
  if (/^(by|translated|illustrated|with (illustrations|notes)|with notes|edited|revised|copyright|vol\b|volume \w+$|in \w+ volumes|(the )?translation)/i.test(h.trim())) return true;
  if (/^(for|from) (the|mclean)/i.test(h.trim()) && /\b1[6-9]\d\d\b/.test(h)) return true; // "For the Independent Journal. Saturday, October 27, 1787"
  if (meta?.title && (k === plainKey(meta.title) || plainKey(meta.title).startsWith(k + " ") || k.startsWith(plainKey(meta.title)) && !CHAPTERISH.test(h))) return true;
  if (meta?.author && k === plainKey(meta.author)) return true;
  // A line of the title split over two headings: "OEDIPUS" then "KING OF THEBES".
  if (meta?.title && k.length > 3 && (" " + plainKey(meta.title) + " ").includes(" " + k + " ") && !CHAPTERISH.test(h)) return true;
  return false;
}

/**
 * A book's text in chapters, for reading one at a time. A chapter-like heading ("Chapter IV", "Act II",
 * "Stave Three") always starts a new chapter once there's text before it; other headings (captions,
 * headlines, essay titles) only once the stretch before has some length. Very long stretches with no
 * headings are cut at paragraph boundaries. Chapter titles that repeat get their part in front.
 */
const FRONT_MATTER = /^(preface|foreword|introduction|note|dedication|to the reader|advertisement|author’s note|author's note)\b/i;
const CAST = /^(characters|persons|dramatis personae|the persons)\b/i;

export function bookSections(blocks: Block[], meta?: { title?: string; author?: string }): Section[] {
  const out: (Section & { part?: string })[] = [];
  let cur: Section & { part?: string } = { start: 0, end: 0, title: "", words: 0, heads: [] };
  let part: string | undefined;
  blocks.forEach((b, i) => {
    if (b.type === "h") {
      const chapterish = CHAPTERISH.test(b.text);
      // An act or scene always starts afresh, even after a short cast list.
      const staged =
        /^(act|scene)\s+([IVXLC\d]+|the|first|second|third|fourth|fifth|one|two|three|four|five)\b/i.test(b.text.trim()) ||
        /^(first|second|third|fourth|fifth) act\b/i.test(b.text.trim());
      // A preface or note ends at the next heading: they have no headings of their own ("The Custom-House"
      // after The Scarlet Letter's short preface starts a new section).
      const afterFront = FRONT_MATTER.test(cur.title || cur.heads!.join(" ")) && cur.words >= 40;
      if ((staged && cur.words > 0) || (chapterish && cur.words >= 40) || afterFront || cur.words >= 1000) {
        out.push({ ...cur, end: i });
        cur = { start: i, end: 0, title: "", words: 0, heads: [], part };
      }
      if (cur.words === 0 || (!cur.title && cur.words < 40)) {
        const t = tidyHeading(b.text);
        if (PARTISH.test(t)) part = cur.part = t.split(/[.:—–]\s/)[0];
        // Headings it opens with are set as its opening; one after a few lines (an epigraph) only names it.
        if (titlePageLine(t, meta)) return;
        if (cur.words === 0) cur.heads!.push(t);
        else cur.title = t;
      }
      return;
    }
    if (!cur.title && cur.heads!.length) cur.title = cur.heads!.slice(-2).join(" · ");
    cur.words += count(b.text ?? "");
  });
  out.push({ ...cur, end: blocks.length });
  // A short last stretch joins the chapter before it.
  if (out.length > 1 && out[out.length - 1].words < 120) {
    const last = out.pop()!;
    out[out.length - 1].end = last.end;
    out[out.length - 1].words += last.words;
  }
  // A cast list with the whole play after it (a Greek tragedy, no acts) is the play: call it by the book's name.
  for (const s of out)
    if (CAST.test(s.title) && s.words > 2000 && meta?.title) s.title = tidyHeading(meta.title);
  // Stretches over 9,000 words (about 40 minutes): cut about every 5,000, at a paragraph.
  const cut: (Section & { part?: string })[] = [];
  for (const s of out) {
    if (s.words <= 9000) {
      cut.push(s);
      continue;
    }
    const n = Math.round(s.words / 5000);
    const each = s.words / n;
    let from = s.start;
    let w = 0;
    let k = 1;
    for (let i = s.start; i < s.end; i++) {
      w += blocks[i].type === "img" ? 0 : count(blocks[i].text ?? "");
      if (w >= each * k && k < n && blocks[i + 1]?.type !== "h") {
        cut.push({ ...s, start: from, end: i + 1, words: Math.round(each), title: k === 1 ? s.title : s.title ? `${s.title}, ${k}` : "", heads: k === 1 ? s.heads : [] });
        from = i + 1;
        k++;
      }
    }
    cut.push({ ...s, start: from, end: s.end, words: Math.round(s.words - each * (k - 1)), title: k === 1 ? s.title : s.title ? `${s.title}, ${k}` : "", heads: k === 1 ? s.heads : [] });
  }
  // "Chapter Two" three times: say which part.
  const seen = new Map<string, number>();
  for (const s of cut) seen.set(s.title, (seen.get(s.title) ?? 0) + 1);
  return cut.map(({ part: p, ...s }) =>
    s.title && p && (seen.get(s.title) ?? 0) > 1 && !s.title.startsWith(p) ? { ...s, title: `${p} · ${s.title}` } : s,
  );
}

export const blockWords = (b: Block) =>
  b.type === "img" ? 0 : count(b.text ?? "");

/** "CHAPTER II." → "Chapter II": capitals and a closing full stop tidied, Roman numerals kept. */
export function tidyHeading(h: string) {
  const t = h
    .replace(/\b((?:[A-Z] ){2,}[A-Z])\b/g, (m) => m.replace(/ /g, "")) // "C H A P" → "CHAP"
    .replace(/\s*(\(\d+\)|<\d+>|\[\d+\]|=)+\s*$/, "") // page numbers and note marks
    .replace(/\.\s*$/, "")
    .replace(/\.([”"’])\s*$/, "$1") // "Introductory to “The Scarlet Letter.”"
    .replace(/\s{2,}/g, " ")
    .replace(/^((?:chapter|book|part|stave|act)\s+[IVXLC\d]+\.)(?=[A-Za-z])/i, "$1 ") // "CHAPTER I.The Period" → "CHAPTER I. The Period"
    .trim();
  // Words in capitals ("CHAPTER VII—CRAVATTE", "JONATHAN HARKER’S JOURNAL—continued") in title case; roman
  // numerals stay as they are, and small words go lower case unless they start the heading.
  const SMALL = /^(a|an|and|as|at|but|by|for|in|of|on|or|the|to|with)$/i;
  let first = true;
  const out = t.replace(/[A-Za-z][A-Za-z'’]*/g, (w, at: number) => {
    const start = first || /[“"‘(]\s*$/.test(t.slice(0, at)); // the first word, or the first inside quotes
    first = false;
    if (w.length < 2 || w !== w.toUpperCase()) return w;
    if (/^[IVXLC]+$/.test(w)) return w;
    const lower = w.toLowerCase();
    if (!start && SMALL.test(lower)) return lower;
    return lower[0].toUpperCase() + lower.slice(1);
  });
  // The title after a number starts with a capital: "I. The Burial of the Dead".
  return out.replace(/^((?:(?:chapter|book|part|act|canto|stave)\s+)?[IVXLC\d]+[.:—]\s+)([a-z])/i, (_, a: string, c: string) => a + c.toUpperCase());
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

const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
function roman(s: string) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN[s[i]], next = ROMAN[s[i + 1]] ?? 0;
    n += v < next ? -v : v;
  }
  return n;
}

/** The chapter number a title names: "Chapter 3", "CHAPTER III", "Chapter Three", "03 - Chapter 3". */
export function chapterNumber(title: string): number | undefined {
  const t = title.toLowerCase();
  const m = t.match(/\b(?:chapter|chap\.?|stave|book|part|act|letter)\s+([0-9]+|[ivxlc]+\b|[a-z]+)/);
  if (m) {
    const v = m[1];
    if (/^\d+$/.test(v)) return Number(v);
    if (/^[ivxlc]+$/.test(v)) return roman(v);
    const w = WORDS.indexOf(v);
    if (w >= 0) return w + 1;
  }
  const bare = t.match(/^\s*([ivxlc]+|\d+)\.?\s*$/);
  return bare ? (/^\d+$/.test(bare[1]) ? Number(bare[1]) : roman(bare[1])) : undefined;
}

/**
 * The recording's chapter for the chapter you're reading: the one with the same number, else the same
 * position when the two have as many chapters, else the same share of the way through.
 */
export function recordingChapterFor(section: number, sectionTitles: string[], recordingTitles: string[]): number {
  if (!recordingTitles.length) return 0;
  const n = chapterNumber(sectionTitles[section] ?? "");
  if (n !== undefined) {
    const hit = recordingTitles.findIndex((t) => chapterNumber(t) === n);
    if (hit >= 0) return hit;
  }
  if (sectionTitles.length === recordingTitles.length) return Math.min(section, recordingTitles.length - 1);
  return Math.min(recordingTitles.length - 1, Math.round((section / Math.max(1, sectionTitles.length)) * recordingTitles.length));
}

/** A chapter named as briefly as it can be: "Chapter 3" from "Chapter III · The Prison-Door", else its own title. */
export function shortChapter(title: string | undefined, index: number) {
  // The most specific part first: "Book the First · Chapter I. The Period" is Chapter 1.
  const parts = (title ?? "").split(" · ").reverse();
  for (const part of parts) {
    const n = chapterNumber(part);
    const word = part.match(/^(chapter|stave|act|book|part|letter|scene)\b/i)?.[1];
    if (n !== undefined && word) return `${word[0].toUpperCase()}${word.slice(1).toLowerCase()} ${n}`;
  }
  return parts[0] || `Part ${index + 1}`;
}
