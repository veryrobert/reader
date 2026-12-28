import "server-only";
import { parseHTML } from "linkedom";
import type { ShelfBook } from "./index";
import { SHELVES } from "./index";

// Searching the free catalogues: Project Gutenberg for text, LibriVox for recordings. The same book
// from both becomes one result with its text and its recording, when the titles and author agree.

const DAY = 86400;
const UA = { "user-agent": "reader/1.0 (personal read-later app)" };

async function json(url: string) {
  const res = await fetch(url, { headers: UA, next: { revalidate: DAY }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

const decode = (s: string) => (s.includes("&") ? (parseHTML(`<p>${s.replace(/</g, "&lt;")}</p>`).document.querySelector("p")?.textContent ?? s) : s);
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** "A Christmas Carol in Prose; Being a Ghost Story" → "christmas carol in prose". */
export function titleKey(t: string) {
  return t
    .toLowerCase()
    .split(/[;:(\[]|,\s*or[,\s]/)[0]
    .replace(/&/g, "and")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/^\s*(the|an|a)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}
const surname = (a: string) => a.toLowerCase().replace(/[^a-z\s-]/g, " ").trim().split(/\s+/).pop() ?? "";
/** Shown title: the part before a subtitle. */
const shortTitle = (t: string) => {
  const s = t.replace(/\s*\((version|vol\.?|volume) [^)]*\)/gi, "").replace(/\s*\(English\)$/, "");
  return tidy(s.split(/;|:\s|,\s*or[,\s]/i)[0]) || tidy(s);
};

// Covers chosen for the shelves are reused when a result is a shelf book.
const shelfCovers = new Map<string, string>();
for (const s of SHELVES) for (const b of s.books ?? []) if (b.cover) {
  if (b.gutenberg) shelfCovers.set(`g${b.gutenberg}`, b.cover);
  if (b.librivox) shelfCovers.set(`l${b.librivox}`, b.cover);
}

type Hit = { title: string; author: string; gutenberg?: number; librivox?: number; cover?: string };

async function gutenberg(q: string): Promise<Hit[]> {
  const res = await fetch(`https://www.gutenberg.org/ebooks/search.opds/?query=${encodeURIComponent(q)}`, {
    headers: UA,
    next: { revalidate: DAY },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return [];
  const xml = await res.text();
  const hits: Hit[] = [];
  for (const e of xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []) {
    const id = Number(e.match(/<id>[^<]*\/ebooks\/(\d+)\.opds<\/id>/)?.[1]);
    if (!id) continue;
    const title = decode(tidy(e.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""));
    const author = decode(tidy(e.match(/<content type="text">([^<]*)<\/content>/)?.[1] ?? "")).replace(/^\d[\d,]* downloads?$/, "");
    // English editions only (others carry their language: "Die Verwandlung (German)").
    if (/\((?!English\))[A-Z][a-z]+\)$/.test(title)) continue;
    if (title) hits.push({ title, author, gutenberg: id });
  }
  return hits;
}

type LvBook = { id: string; title: string; totaltimesecs?: number; authors?: { first_name?: string; last_name?: string }[]; coverart_jpg?: string };

async function librivox(q: string): Promise<Hit[]> {
  const base = "https://librivox.org/api/feed/audiobooks?format=json&coverart=1&limit=500&fields={id,title,authors,totaltimesecs,coverart_jpg}";
  const bare = q.replace(/^\s*(the|an|a)\s+/i, "").trim();
  const words = bare.split(/\s+/);
  const find = async (field: "title" | "author", value: string, anchored: boolean) => {
    const d = (await json(`${base}&${field}=${encodeURIComponent((anchored ? "^" : "") + value)}`).catch(() => null)) as { books?: LvBook[] } | null;
    return d?.books ?? [];
  };
  // By title (from the start, then anywhere) and by author's surname.
  // Title and author at once, so a slow LibriVox can't hold the answer past the function's limit.
  const [anchored, byAuthor] = await Promise.all([
    find("title", bare, true),
    words.length <= 3 ? find("author", words[words.length - 1], true) : Promise.resolve([] as LvBook[]),
  ]);
  const byTitle = anchored.length ? anchored : await find("title", bare, false);
  const seen = new Set<string>();
  return [...byTitle, ...byAuthor]
    .filter((b) => (b.totaltimesecs ?? 0) > 0 && !seen.has(b.id) && seen.add(b.id))
    .map((b) => {
      const a = b.authors?.[0];
      return {
        title: decode(tidy(b.title)),
        author: tidy(`${a?.first_name ?? ""} ${a?.last_name ?? ""}`),
        librivox: Number(b.id),
        cover: b.coverart_jpg?.replace(/^http:/, "https:"),
      };
    });
}

/** Same book: the same author, and one title is the other or starts with it. */
function same(a: Hit, b: Hit) {
  if (!a.author || surname(a.author) !== surname(b.author)) return false;
  const x = titleKey(a.title);
  const y = titleKey(b.title);
  if (!x || !y) return false;
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
}

export async function searchBooks(query: string): Promise<ShelfBook[]> {
  const q = tidy(query).slice(0, 100);
  if (q.length < 2) return [];
  const [texts, recordings] = await Promise.all([gutenberg(q).catch(() => []), librivox(q).catch(() => [])]);
  const out: ShelfBook[] = [];
  const used = new Set<number>();
  for (const t of texts) {
    // One recording per text: the first that matches and isn't taken.
    const r = recordings.find((r) => !used.has(r.librivox!) && same(t, r));
    if (r) used.add(r.librivox!);
    out.push({
      title: shortTitle(t.title),
      author: t.author || r?.author || "",
      gutenberg: t.gutenberg,
      librivox: r?.librivox,
      cover: shelfCovers.get(`g${t.gutenberg}`) ?? (r ? shelfCovers.get(`l${r.librivox}`) : undefined),
    });
  }
  // Recordings with no text found: after the texts, in LibriVox's order.
  for (const r of recordings) if (!used.has(r.librivox!)) out.push({ title: shortTitle(r.title), author: r.author, librivox: r.librivox, cover: shelfCovers.get(`l${r.librivox}`) ?? r.cover });
  // Books whose title or author matches the words come first.
  const words = titleKey(q).split(" ").filter(Boolean);
  const score = (b: ShelfBook) => {
    const hay = `${titleKey(b.title)} ${b.author.toLowerCase()}`;
    return words.filter((w) => hay.includes(w)).length;
  };
  return out.map((b, i) => ({ b, i, s: score(b) })).sort((x, y) => y.s - x.s || x.i - y.i).map((x) => x.b).slice(0, 120);
}
