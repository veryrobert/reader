import "server-only";
import { parseHTML } from "linkedom";
import { newId, splitLong } from "../extract";
import type { Article, Block, Chapter } from "../types";

// The Library's two sources, read on the server: Project Gutenberg for the text, LibriVox for
// recordings. Nothing here downloads or re-hosts audio: chapters keep their archive.org addresses.

const UA = "Mozilla/5.0 (compatible; reader-library)";
const DAY = 86_400;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
/** Text with its HTML entities turned back into characters (&amp; → &, &#8217; → ’). */
const decode = (s: string) => (s.includes("&") ? (parseHTML(`<p>${s.replace(/</g, "&lt;")}</p>`).document.querySelector("p")?.textContent ?? s) : s);
const https = (u: string) => u.replace(/^http:\/\//, "https://");

async function get(url: string, init: RequestInit & { next?: { revalidate: number } } = {}) {
  return fetch(url, { headers: { "user-agent": UA }, next: { revalidate: DAY }, ...init });
}

// ---- Project Gutenberg ------------------------------------------------------------------------

export const gutenbergUrl = (id: number) => `https://www.gutenberg.org/ebooks/${id}`;
export const gutenbergCover = (id: number) => `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg`;

/** The book's catalogue entry: title, author and the summary Gutenberg writes for it. */
export async function gutenbergEntry(id: number): Promise<{ title: string; author: string; summary: string } | null> {
  const res = await get(`https://www.gutenberg.org/ebooks/${id}.opds`).catch(() => null);
  if (!res?.ok) return null;
  const xml = await res.text();
  const entry = xml.slice(xml.indexOf("<entry>"));
  const text = entry.replace(/<[^>]+>/g, "\n");
  const field = (name: string) => text.match(new RegExp(`${name}:[ \\t]*\\n*\\s*([^\\n]+)`))?.[1]?.trim() ?? "";
  const summary = decode(clean(field("Summary").replace(/\(This is an automatically generated summary\.\)/i, "")));
  const author = decode(field("Author"))
    .replace(/,?\s*\d{1,4}\??\s*(BCE)?\s*-\s*\d{0,4}\??\s*(BCE)?$/, "")
    .replace(/\s*\([^)]*\)/g, "")
    .trim();
  const [last, rest] = author.split(/,\s*/);
  // "Marcus Aurelius, Emperor of Rome" is a name and a role, not "Last, First".
  const first = rest && !/^(emperor|king|queen|saint|pope|lord|sir)\b/i.test(rest) ? rest : "";
  return {
    title: decode(clean(entry.match(/<title>([^<]*)<\/title>/)?.[1] ?? "")),
    // "Leonardo, da Vinci" keeps its order; "Austen, Jane" turns round; a role is dropped.
    author: first ? (/^[a-z]/.test(first) ? `${last} ${first}` : `${first} ${last}`) : rest ? last : author,
    summary,
  };
}

/** About how many words the book has, from the size of its plain-text file. */
export async function gutenbergWords(id: number): Promise<number | null> {
  const res = await get(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, { method: "HEAD", headers: { "user-agent": UA, "accept-encoding": "identity" } }).catch(() => null);
  const bytes = Number(res?.headers.get("content-length"));
  return res?.ok && bytes ? Math.round((bytes - 20_000) / 5.8) : null; // less the licence, about 5.8 bytes a word
}

/** The book's text as an article: chapter headings and paragraphs, without Gutenberg's header and licence. */
// What a Gutenberg edition carries that isn't the book: its header and licence, page numbers, contents,
// footnote dumps, captions and transcriber's notes.
const JUNK = [
  "#pg-header, #pg-footer, .pagenum, .toc, .toc2, table, script, style",
  ".footnote, .footnotes, .foot, .fnanchor, .caption, [class*='caption'], [class^='fig'], [class*=' fig'], [class*='illow']",
  ".transnote, .tn, .tnbox, .trans-note, .tnote",
].join(", ");
// Chapter-like headings: always the start of something, never front or back matter.
const CHAPTERISH = /^(chapter|chap\.?|book|part|act|stave|canto|letter|federalist)\b|^[IVXLC]+\.?$|^[IVXLC]+\.\s/i;
const PRINTER = /^(Printed by|Electrotyped|Chiswick Press|Grosset|Copyright|Entered according to|Published by|All rights reserved)|\bCHISWICK PRESS\b|\bGrosset & Dunlap\b/i;
const CONTENTS = /^((table of )?contents( of vol(ume)?\.? [ivx\d]+)?|list of (illustrations|plates)|illustrations|detailed contents|complete contents)\.?$/i;
const FRONT = /^(Produced by|E-?text prepared by|This e-?text was produced|Transcribed from the|\[?Transcriber['’]?s? notes?|TRANSCRIBER|PG Editor|The Project Gutenberg e-?Book|There are several editions of this ebook|This text is a combination of etexts|Preface to the Project Gutenberg|THIS EBOOK WAS ONE OF PROJECT GUTENBERG|Credits:|Copyright|All rights reserved|Printed in|Published by|Entered according to)/i;

/** A poem's lines, one to a line: <br>s and line divs become line breaks. */
function verseText(el: Element) {
  const html = el.innerHTML.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(div|p)>/gi, "\n");
  const text = parseHTML(`<div>${html}</div>`).document.querySelector("div")?.textContent ?? "";
  return text
    .split("\n")
    .map((l) => clean(l))
    .filter(Boolean)
    .join("\n");
}

/** Raise this when the parser changes: books saved with an older one are parsed again (lib/library/reparse.ts). */
export const PARSER = 2;

export async function gutenbergArticle(url: string): Promise<Article | null> {
  const id = Number(url.match(/^https?:\/\/(?:www\.)?gutenberg\.org\/(?:ebooks|cache\/epub)\/(\d+)/)?.[1]);
  if (!id) return null;
  const [res, entry] = await Promise.all([get(`https://www.gutenberg.org/cache/epub/${id}/pg${id}-images.html`, { next: { revalidate: 0 } }), gutenbergEntry(id)]);
  if (!res.ok) throw new Error(`Project Gutenberg returned ${res.status} for that book.`);
  const { document } = parseHTML(await res.text());
  for (const el of document.querySelectorAll(JUNK)) el.remove();
  // Drop caps: "A lthough" → "Although".
  for (const cap of document.querySelectorAll(".dropcap, .drop-cap, .dropcaps")) {
    const next = cap.nextSibling;
    if (next && next.nodeType === 3) next.textContent = (next.textContent ?? "").replace(/^\s+/, "");
  }

  const blocks: Block[] = [];
  for (const el of document.querySelectorAll("h1, h2, h3, h4, p, blockquote, div.poem, div.stanza, pre, div.l, div.line")) {
    const tag = el.tagName.toLowerCase();
    // Verse set in <pre>: a block per stanza, lines kept.
    if (tag === "pre") {
      for (const stanza of (el.textContent ?? "").split(/\n\s*\n/)) {
        const lines = stanza.split("\n").map((l) => clean(l)).filter(Boolean);
        if (lines.length) blocks.push({ type: "quote", text: lines.join("\n"), verse: true });
      }
      continue;
    }
    // Verse set a line to a div: a run of them is one stanza (inside a stanza or poem div, that div is).
    if (el.matches("div.l, div.line")) {
      if (el.parentElement?.closest("div.stanza, div.poem, p, blockquote")) continue;
      const prev = el.previousElementSibling;
      if (prev?.matches("div.l, div.line")) continue;
      const lines: string[] = [];
      for (let n: Element | null = el; n?.matches("div.l, div.line"); n = n.nextElementSibling) lines.push(clean(n.textContent ?? ""));
      const text = lines.filter(Boolean).join("\n");
      if (text) blocks.push({ type: "quote", text, verse: true });
      continue;
    }
    // A quote made of paragraphs is read paragraph by paragraph; one inside another only once.
    if (tag === "blockquote" && (el.querySelector("p, div.poem, div.stanza") || el.parentElement?.closest("blockquote"))) continue;
    // A poem: each stanza once, whether it's one div or stanzas inside it, unless it's set in paragraphs.
    if (el.matches("div.poem") && el.querySelector("p, div.stanza")) continue;
    if (el.matches("div.stanza") && (el.querySelector("p") || el.parentElement?.closest("div.stanza"))) continue;
    if (tag === "div") {
      const text = verseText(el);
      if (text) blocks.push({ type: "quote", text, verse: true });
      continue;
    }
    let text = clean(el.textContent ?? "");
    if (!text) continue;
    // A line of a contents list: almost all of it is links within the book.
    const linked = [...el.querySelectorAll('a[href^="#"]')].reduce((n, a) => n + clean(a.textContent ?? "").length, 0);
    if (!tag.startsWith("h") && linked >= text.length * 0.9) continue; // (headings often link back to the contents)
    if (/^\d+\s*\(return\)/.test(text) || (/^\[\d+\]/.test(text) && linked)) continue; // footnotes
    if (CONTENTS.test(text) || (tag.startsWith("h") && text.length < 40 && /\bcontents\b/i.test(text))) continue;
    if (blocks.length < 25 && (FRONT.test(text) || PRINTER.test(text) || /[^\s<>]+@[^\s<>]+\.\w|Distributed Proofread/i.test(text))) continue;
    if (/^(\S ){3,}\S$/.test(text)) text = text.replace(/ /g, ""); // "D R A C U L A"
    const quoted = tag === "blockquote" || tag === "div" || Boolean(el.closest("blockquote"));
    if (tag.startsWith("h")) blocks.push({ type: "h", text: text.slice(0, 300), level: tag === "h1" ? 1 : 2 });
    else if (el.closest("div.poem, div.stanza") || (tag === "p" && el.querySelector("br") && el.closest("blockquote, .poetry, .verse")))
      blocks.push({ type: "quote", text: verseText(el), verse: true });
    else splitLong(text).forEach((part, k) => blocks.push({ type: quoted ? "quote" : "p", text: part, ...(k ? { cont: true } : {}) }));
  }
  // A contents list set as plain paragraphs ("CHAPTER I. Civilizing Huck…"), before the first chapter.
  const firstChapter = blocks.findIndex((b) => b.type === "h" && CHAPTERISH.test(b.text));
  if (firstChapter > 0) {
    const listy = (b: Block) => b.type === "p" && b.text.length < 160 && /^(chapter|chap\.|[IVXLC]+\.|\d+\.)\s/i.test(b.text);
    for (let i = 0; i < firstChapter; ) {
      let j = i;
      while (j < firstChapter && listy(blocks[j])) j++;
      if (j - i >= 3) {
        blocks.splice(i, j - i);
        break;
      }
      i = j + 1;
    }
  }
  // The index and endnotes at the back.
  // The index and endnotes at the back: only where no chapter, act or book follows them.
  const back = blocks.findIndex(
    (b, i) =>
      i > blocks.length * 0.66 &&
      b.type === "h" &&
      /^(index|footnotes|notes|endnotes)[.:]?$/i.test(b.text) &&
      !blocks.slice(i + 1).some((c) => c.type === "h" && CHAPTERISH.test(c.text)),
  );
  if (back > 0) blocks.length = back;
  // Transcriber's notes, adverts and printers' lines at the very end.
  for (let i = Math.max(0, blocks.length - 40); i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === "h" && /transcriber|advertis|by the same author|books by|grosset/i.test(b.text)) {
      blocks.length = i;
      break;
    }
  }
  // Publishers' lists of their other books.
  const advert = blocks.findIndex((b, i) => i > blocks.length - 30 && /\bG\. ?& ?D\.|Grosset|Copyrighted Fiction|A\. ?L\. ?Burt|Popular Copyrights|It is a selected list|Ask for (a )?complete/i.test(b.text));
  if (advert > 0) blocks.length = advert;
  for (let i = blocks.length - 1; i >= Math.max(0, blocks.length - 12); i--)
    if (PRINTER.test(blocks[i].text) || /\bGrosset\b|Transcriber/i.test(blocks[i].text)) blocks.splice(i, 1);
  while (blocks.at(-1)?.type === "h") blocks.pop(); // a heading with nothing after it
  if (blocks.filter((b) => b.type === "p").length < 5) throw new Error("Couldn't find the text of that book.");

  const wordCount = blocks.reduce((n, b) => n + b.text.split(/\s+/).length, 0);
  const title = entry?.title || clean(document.querySelector("title")?.textContent ?? "").replace(/ \| Project Gutenberg$/, "");
  return {
    id: newId(),
    url: gutenbergUrl(id),
    title: title.slice(0, 300),
    site: "Project Gutenberg",
    domain: "gutenberg.org",
    author: entry?.author || undefined,
    description: entry?.summary || undefined,
    image: gutenbergCover(id),
    wordCount,
    minutes: Math.max(1, Math.round(wordCount / 230)),
    savedAt: new Date().toISOString(),
    parser: PARSER,
    blocks,
  };
}

// ---- LibriVox -----------------------------------------------------------------------------------

type LvSection = { title?: string; listen_url?: string; playtime?: string; readers?: { display_name?: string }[] };
type LvBook = {
  id: string;
  title: string;
  description?: string;
  url_librivox?: string;
  totaltimesecs?: number;
  coverart_jpg?: string;
  authors?: { first_name?: string; last_name?: string }[];
  sections?: LvSection[];
};

export const librivoxRef = (id: number) => `https://librivox.org/api/feed/audiobooks?id=${id}`;

/** One recording with its chapters, or null if LibriVox doesn't have it. */
export async function librivoxBook(id: number): Promise<{
  id: number;
  title: string;
  author: string;
  url: string;
  description: string;
  seconds: number;
  cover?: string;
  chapters: Chapter[];
} | null> {
  const res = await get(`https://librivox.org/api/feed/audiobooks?id=${id}&extended=1&coverart=1&format=json`).catch(() => null);
  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as { books?: LvBook[] } | null;
  const b = json?.books?.[0];
  if (!b) return null;
  const chapters: Chapter[] = (b.sections ?? [])
    .filter((s) => s.listen_url)
    .map((s, i) => ({
      title: clean(s.title || `Chapter ${i + 1}`),
      src: https(s.listen_url!),
      duration: Number(s.playtime) || 0,
      reader: s.readers?.[0]?.display_name || undefined,
    }));
  const a = b.authors?.[0];
  return {
    id,
    title: clean(b.title),
    author: clean(`${a?.first_name ?? ""} ${a?.last_name ?? ""}`),
    url: https(b.url_librivox || librivoxRef(id)),
    description: decode(clean((b.description ?? "").replace(/<[^>]+>/g, " "))),
    seconds: b.totaltimesecs || chapters.reduce((n, c) => n + c.duration, 0),
    cover: b.coverart_jpg ? https(b.coverart_jpg) : undefined,
    chapters,
  };
}

/** A recording saved to the queue: it plays chapter after chapter, with the book's description as its text. */
export async function librivoxArticle(url: string, cover?: string): Promise<Article | null> {
  const id = Number(url.match(/^https?:\/\/(?:www\.)?librivox\.org\/api\/feed\/audiobooks\?id=(\d+)/)?.[1]);
  if (!id) return null;
  const book = await librivoxBook(id);
  if (!book) throw new Error("LibriVox doesn't have that recording any more.");
  if (!book.chapters.length) throw new Error("That recording has no chapters to play yet.");
  const blocks: Block[] = (book.description ? splitLong(book.description) : [`Read for LibriVox.`]).map((text) => ({ type: "p", text }));
  return {
    id: newId(),
    url: book.url,
    title: book.title.slice(0, 300),
    site: "LibriVox",
    domain: "librivox.org",
    author: book.author || undefined,
    description: book.description.slice(0, 500) || undefined,
    image: cover || book.cover,
    audio: book.chapters[0].src,
    duration: book.seconds,
    chapters: book.chapters,
    wordCount: blocks.reduce((n, b) => n + b.text.split(/\s+/).length, 0),
    minutes: Math.max(1, Math.round(book.seconds / 60)),
    savedAt: new Date().toISOString(),
    blocks,
  };
}

/** A book's text with its LibriVox recording added: read it, listen to it, or follow the text while it plays. */
export async function withRecording(article: Article, librivox: number): Promise<Article> {
  const book = await librivoxBook(librivox).catch(() => null);
  if (!book?.chapters.length) return article;
  return { ...article, audio: book.chapters[0].src, duration: book.seconds, chapters: book.chapters };
}
