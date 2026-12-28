// server-only: imported by API routes and scripts
import "server-only";
import STORED from "./details.json";

// What the filters need to know about a Gutenberg book, from its catalogue entry: what kind of book it
// is (from its subjects), when it was written (from its author's dates) and how long it is (from the size
// of its plain e-book).

export type Kind = "novels" | "plays" | "poetry" | "stories" | "nonfiction";
export type Era = "before1800" | "1800s" | "1900s";
export type Length = "short" | "medium" | "long";
export type Details = { kind?: Kind; era?: Era; words?: number };
export type Filters = { kind?: Kind; era?: Era; length?: Length; audio?: boolean };

const WEEK = 7 * 86400;
const UA = { "user-agent": "reader/1.0 (personal read-later app)" };

/** The kind of book from its Library of Congress subjects. */
export function kindOf(subjects: string[]): Kind | undefined {
  if (!subjects.length) return undefined;
  // A book about plays or poems ("Greek drama -- History and criticism") is non-fiction.
  const own = subjects.filter((x) => !/criticism|history and|study and teaching|philosophy|aesthetics/i.test(x));
  if (!own.length) return "nonfiction";
  const s = own.join(" | ").toLowerCase();
  if (/\bdrama\b|tragedies|comedies|\bplays\b/.test(s)) return "plays";
  if (/poetry|\bpoems\b|sonnets|\bverse\b|epic poetry|ballads/.test(s)) return "poetry";
  if (/short stories/.test(s)) return "stories";
  // "Horror tales" with "Psychological fiction" is a novel (Jekyll and Hyde); tales alone are stories.
  if (/fiction|novels?\b|love stories|romances|adventure stories|detective and mystery stories/.test(s)) return "novels";
  if (/\btales\b|fables/.test(s)) return "stories";
  return "nonfiction";
}

/** When it was written, from the author's dates ("1775-1817", "427? BCE-347? BCE"). */
export function eraOf(dates: string): Era | undefined {
  const bce = /BCE|BC\b/.test(dates);
  const years = [...dates.matchAll(/\d{1,4}/g)].map((m) => Number(m[0]));
  if (!years.length) return undefined;
  if (bce) return "before1800";
  const [born, died] = years;
  const writing = died ?? born + 40; // most of a life's writing is somewhere in the middle
  const mid = died ? Math.round((born + 25 + died) / 2) : writing;
  return mid < 1800 ? "before1800" : mid < 1900 ? "1800s" : "1900s";
}

/** Reading time at about 230 words a minute: under 4 hours, 4 to 12, or more. */
export const lengthOf = (words: number): Length => (words < 55_000 ? "short" : words < 165_000 ? "medium" : "long");

const cache = new Map<number, Promise<Details>>();

/** A book's details: from the shelves' stored list, else the catalogue (remembered for this server's life). */
export function bookDetails(id: number): Promise<Details> {
  const known = (STORED as Record<string, Details>)[id];
  if (known) return Promise.resolve(known);
  if (!cache.has(id)) cache.set(id, fetchDetails(id).then((d) => (Object.keys(d).length ? d : (cache.delete(id), d))));
  return cache.get(id)!;
}

export function fetchDetails(id: number): Promise<Details> {
  {
    return (
      fetch(`https://www.gutenberg.org/ebooks/${id}.opds`, { headers: UA, next: { revalidate: WEEK }, signal: AbortSignal.timeout(8000) })
        .then((r) => (r.ok ? r.text() : ""))
        .then(parseDetails)
        .catch((): Details => ({}))
    );
  }
}

export function parseDetails(xml: string): Details {
  if (!xml) return {};
  const subjects = [...xml.matchAll(/scheme="http:\/\/purl\.org\/dc\/terms\/LCSH" term="([^"]*)"/g)].map((m) => m[1]);
  const dates = xml.match(/<p>Author: [^<]*?,\s*([^<,]*\d[^<,]*)<\/p>/)?.[1] ?? "";
  // The plain EPUB without pictures is about 4 bytes a word.
  const bytes = Number(xml.match(/length="(\d+)" href="[^"]*\.epub\.noimages"/)?.[1]);
  return { kind: kindOf(subjects), era: eraOf(dates), words: bytes ? Math.round(bytes / 4) : undefined };
}

/** Whether a book's details fit the filters; a book whose details are unknown doesn't. */
export function fits(d: Details & { librivox?: number }, f: Filters): boolean {
  if (f.audio && !d.librivox) return false;
  if (f.kind && d.kind !== f.kind) return false;
  if (f.era && d.era !== f.era) return false;
  if (f.length && (!d.words || lengthOf(d.words) !== f.length)) return false;
  return true;
}

export const anyFilter = (f: Filters) => Boolean(f.kind || f.era || f.length || f.audio);

/** Gutenberg's subject search for each kind, for browsing with nothing typed. */
export const SUBJECT: Record<Kind, string> = {
  novels: "fiction",
  plays: "drama",
  poetry: "poetry",
  stories: "short stories",
  nonfiction: "history",
};
