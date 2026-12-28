import "server-only";
import { parseHTML } from "linkedom";
import type { ShelfBook } from "./index";
import { SHELVES } from "./index";

// Searching the free catalogues: Project Gutenberg for text, LibriVox for recordings, English only. Each
// work appears once (its most popular edition), with its recording when LibriVox has one made from that
// text or with exactly the same title and author. A doubtful pair stays apart.

const DAY = 86400;
const UA = { "user-agent": "reader/1.0 (personal read-later app)" };
const STOP = new Set(["a", "an", "the", "of", "and", "or", "in", "on", "to", "by", "for", "with", "at", "from", "le", "la", "les", "el", "die", "der", "das"]);

const decode = (s: string) => (s.includes("&") ? (parseHTML(`<p>${s.replace(/</g, "&lt;")}</p>`).document.querySelector("p")?.textContent ?? s) : s);
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** "A Christmas Carol in Prose; Being a Ghost Story" → "christmas carol in prose". */
export function titleKey(t: string) {
  return plain(t)
    .replace(/,\s*(version \d+|complete|unabridged)\b.*$/i, "")
    .replace(/,\s*v\.\s*\d.*$/i, "")
    .split(/[;:(\[]|,\s*or[,\s]/)[0]
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(and other (stories|tales|poems))\b.*$/, "")
    .replace(/\s+in prose\s*$/, "") // "A Christmas Carol in Prose" is A Christmas Carol
    .replace(/^\s*(the|an|a|les|la|le|el|die|der|das)\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}
/** The first author's surname, without accents: "Alexandre Dumas and Auguste Maquet" → "dumas". */
const surname = (a: string) => plain(a.split(/\s+and\s+|,\s*/)[0]).replace(/[^a-z\s-]/g, " ").trim().split(/\s+/).pop() ?? "";
/** Shown title: the part before a subtitle, without edition notes. */
const shortTitle = (t: string) => {
  const s = t
    .replace(/\s*\((?:[^)]*\b)?(version|vol\.?|volume|abridged)\b[^)]*\)/gi, "")
    .replace(/,\s*(version \d+|complete)\b.*$/i, "")
    .replace(/\s*\(English\)$/, "")
    .replace(/\s+in Prose\b/i, "");
  return tidy(s.split(/;|:\s|,\s*or[,\s]/i)[0]) || tidy(s);
};
/** "graf Leo Tolstoy" → "Leo Tolstoy"; "Emperor of Rome Marcus Aurelius" → "Marcus Aurelius". */
const cleanAuthor = (a: string) =>
  tidy(
    a
      .replace(/^\d[\d,]* downloads?$/, "")
      .replace(/^(graf|count|baron|freiherr|sir)\s+/i, "")
      .replace(/^([A-Z]\w+\s+)?(Emperor|King|Queen|Pope)( of( the)? [A-Z]\w+)?\s+/, ""),
  );
// "Book 1", "Vol. 2", "Part III": a piece of a longer work.
const PART = /\b(book|vol\.?|volume|part|tome|v\.|issue|no\.|number)\s*[\divxlc]+\b/i;

// Covers chosen for the shelves are reused when a result is a shelf book.
const shelfCovers = new Map<string, string>();
for (const s of SHELVES)
  for (const b of s.books ?? [])
    if (b.cover) {
      if (b.gutenberg) shelfCovers.set(`g${b.gutenberg}`, b.cover);
      if (b.librivox) shelfCovers.set(`l${b.librivox}`, b.cover);
    }

type Text = { title: string; author: string; gutenberg: number };
type Recording = { title: string; author: string; librivox: number; source?: number; cover?: string };

async function gutenberg(q: string): Promise<Text[]> {
  const res = await fetch(`https://www.gutenberg.org/ebooks/search.opds/?query=${encodeURIComponent(`${q} l.en`)}`, {
    headers: UA,
    next: { revalidate: DAY },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return [];
  const xml = await res.text();
  const out: Text[] = [];
  for (const e of xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []) {
    const id = Number(e.match(/<id>[^<]*\/ebooks\/(\d+)\.opds<\/id>/)?.[1]);
    if (!id) continue;
    // Gutenberg's audio editions (no text to read) carry a different thumbnail.
    if (e.includes("AAAAZiS0dEAP8A")) continue;
    const title = decode(tidy(e.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""));
    if (!title || /Project Gutenberg|\bMagazine\b/i.test(title)) continue;
    if (/\((?!English\))[^()]*(\([^)]*\))?[^()]*\)$/.test(title) && !/\((version|vol)/i.test(title)) continue; // "(French)", "(Modern Greek (1453-))"
    out.push({ title, author: cleanAuthor(decode(tidy(e.match(/<content type="text">([^<]*)<\/content>/)?.[1] ?? ""))), gutenberg: id });
  }
  return out;
}

type LvBook = { id: string; title: string; language?: string; url_text_source?: string; totaltimesecs?: number; authors?: { first_name?: string; last_name?: string }[]; coverart_jpg?: string };

// LibriVox answers "nothing found" with a 404, which the fetch cache doesn't keep: remember those here.
const misses = new Map<string, number>();

async function librivox(field: "title" | "author", value: string): Promise<Recording[]> {
  if (!value) return [];
  const missKey = `${field}:${value.toLowerCase()}`;
  if ((misses.get(missKey) ?? 0) > Date.now()) return [];
  const url = `https://librivox.org/api/feed/audiobooks?format=json&coverart=1&limit=200&fields={id,title,authors,totaltimesecs,coverart_jpg,language,url_text_source}&${field}=${encodeURIComponent(`^${value}`)}`;
  const d = (await fetch(url, { headers: UA, next: { revalidate: DAY }, signal: AbortSignal.timeout(8000) })
    .then((r) => {
      if (r.status === 404) misses.set(missKey, Date.now() + DAY * 1000);
      return r.ok ? r.json() : null;
    })
    .catch(() => null)) as { books?: LvBook[] } | null;
  return (d?.books ?? [])
    .filter((b) => (b.totaltimesecs ?? 0) > 0 && (b.language ?? "English") === "English")
    .map((b) => {
      const a = b.authors?.[0];
      return {
        title: decode(tidy(b.title)),
        author: tidy(`${a?.first_name ?? ""} ${a?.last_name ?? ""}`),
        librivox: Number(b.id),
        source: Number(b.url_text_source?.match(/gutenberg\.org\/(?:etext|ebooks)\/(\d+)/)?.[1]) || undefined,
        cover: b.coverart_jpg?.replace(/^http:/, "https:"),
      };
    });
}

const workKey = (title: string, author: string) => `${titleKey(title)}|${surname(author)}`;
const versioned = (t: string) => /version \d|dramatic|abridged/i.test(t);

export async function searchBooks(query: string): Promise<ShelfBook[]> {
  const found = await searchOnce(query);
  if (found.length) return found;
  // Nothing: a word may be misspelt ("moby dik", "pride and prejudise"). Try without the last word, then the first.
  const words = query.trim().split(/\s+/);
  if (words.length < 2) return [];
  for (const q of [words.slice(0, -1), words.slice(1)].map((w) => w.join(" "))) {
    if (!plain(q).split(" ").some((w) => w.length > 2 && !STOP.has(w))) continue;
    const again = await searchOnce(q);
    if (again.length) return again;
  }
  return [];
}

async function searchOnce(query: string): Promise<ShelfBook[]> {
  // Letters, digits and a few joiners only: Gutenberg stalls on operator-like strings.
  const q = tidy(query.replace(/&/g, " and ").replace(/[^\p{L}\p{N}'’\s-]/gu, " ").replace(/-/g, " ")).slice(0, 100);
  if (!/[\p{L}\p{N}]{2}/u.test(q)) return [];
  const words = plain(q).split(" ").filter((w) => w && !STOP.has(w));
  if (!words.length) return [];
  const key = titleKey(q);

  // Texts, and recordings by the query as a title and by its last word as an author's surname.
  const [found, byTitle, byAuthor] = await Promise.all([
    gutenberg(q).catch(() => []),
    librivox("title", key),
    words.length <= 3 ? librivox("author", words[words.length - 1]) : Promise.resolve([]),
  ]);

  // One row per work: its first (most popular) edition.
  const texts: Text[] = [];
  const seen = new Set<string>();
  for (const t of found) {
    const k = workKey(t.title, t.author);
    if (!seen.has(k) && seen.add(k)) texts.push(t);
  }
  // The top works' own recordings, looked up by their titles.
  const extra = await Promise.all(texts.slice(0, 4).map((t) => (titleKey(t.title) === key ? Promise.resolve([]) : librivox("title", titleKey(t.title)))));
  // An author search only counts where every word of the query is in the title or author (no Philip K.
  // Dick for "Moby Dick").
  const fits = (r: Recording) => {
    const hay = ` ${plain(`${r.title} ${r.author}`).replace(/[^a-z0-9]+/g, " ")} `;
    return words.every((w) => hay.includes(` ${w} `));
  };
  const recs = new Map<number, Recording>();
  for (const r of [...byTitle, ...extra.flat(), ...byAuthor.filter(fits)]) recs.set(r.librivox, r);
  const recordings = [...recs.values()];

  const used = new Set<number>();
  const pick = (t: Text) => {
    const free = recordings.filter((r) => !used.has(r.librivox));
    const tPart = PART.test(t.title);
    const ok = (r: Recording) => tPart || !PART.test(r.title);
    // Made from this very text; else the same title and author, the first unversioned recording first.
    const sameWork = (r: Recording) => surname(r.author) === surname(t.author) && titleKey(r.title) === titleKey(t.title);
    const r =
      free.find((r) => r.source === t.gutenberg && ok(r) && !versioned(r.title)) ??
      free.find((r) => r.source === t.gutenberg && ok(r)) ??
      free.find((r) => sameWork(r) && ok(r) && !versioned(r.title)) ??
      free.find((r) => sameWork(r) && ok(r));
    if (r) used.add(r.librivox);
    return r;
  };
  const rows: (ShelfBook & { k: string })[] = texts.map((t) => {
    const r = pick(t);
    return {
      k: workKey(t.title, t.author),
      title: shortTitle(t.title),
      author: t.author || r?.author || "",
      gutenberg: t.gutenberg,
      librivox: r?.librivox,
      cover: shelfCovers.get(`g${t.gutenberg}`) ?? (r ? shelfCovers.get(`l${r.librivox}`) : undefined),
    };
  });
  // Recordings of works with no text found: one each, the unversioned first.
  const works = new Set(rows.map((r) => r.k));
  const left = recordings.filter((r) => !used.has(r.librivox)).sort((a, b) => Number(versioned(a.title)) - Number(versioned(b.title)));
  for (const r of left) {
    const k = workKey(r.title, r.author);
    // Only recordings the query itself names: not every recording of the top books' titles.
    if (works.has(k) || PART.test(r.title) || !fits(r)) continue;
    works.add(k);
    rows.push({ k, title: shortTitle(r.title), author: r.author, librivox: r.librivox, cover: shelfCovers.get(`l${r.librivox}`) ?? r.cover });
  }

  // Ranking: whole query words in the title or author; the title itself, or one starting with it, first;
  // anthologies and unknown authors last. Otherwise the catalogues' own order (popularity).
  // A query that names an author ("shakespeare", "tolstoy"): their own books first, not books about them.
  const byThem = (b: ShelfBook) => {
    const a = ` ${plain(b.author).replace(/[^a-z]+/g, " ")} `;
    return words.every((w) => a.includes(` ${w} `));
  };
  const authorQuery = rows.filter(byThem).length >= 3;
  const score = (b: ShelfBook) => {
    // Their books in the catalogue's order of popularity: a recording doesn't lift a minor book over a major one.
    if (authorQuery) return (byThem(b) ? 10 : 0) + (b.gutenberg ? 2 : 0);
    const t = ` ${titleKey(b.title)} `;
    const hay = ` ${titleKey(b.title)} ${plain(b.author).replace(/[^a-z]+/g, " ")} `;
    let s = words.filter((w) => hay.includes(` ${w} `)).length * 2;
    if (titleKey(b.title) === key) s += 6;
    else if (t.startsWith(` ${key} `)) s += 3;
    if (b.gutenberg && b.librivox) s += 1;
    if (!b.author || /^(various|anonymous|unknown)$/i.test(b.author)) s -= 4;
    return s;
  };
  return rows
    .map((b, i) => ({ b, i, s: score(b) }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .map(({ b: { k: _k, ...b } }) => b)
    .slice(0, 80);
}

/** The most read books on a subject ("drama", "poetry"), each with its recording where LibriVox has one. */
export async function browseBooks(subject: string): Promise<ShelfBook[]> {
  const found = await gutenberg(`s.${subject}`).catch(() => []);
  const texts: Text[] = [];
  const seen = new Set<string>();
  for (const t of found) {
    const k = workKey(t.title, t.author);
    if (!seen.has(k) && seen.add(k)) texts.push(t);
  }
  const recs = await Promise.all(texts.map((t) => librivox("title", titleKey(t.title)).catch(() => [])));
  return texts.map((t, i) => {
    const r =
      recs[i].find((r) => r.source === t.gutenberg && !versioned(r.title)) ??
      recs[i].find((r) => surname(r.author) === surname(t.author) && titleKey(r.title) === titleKey(t.title) && !versioned(r.title));
    return {
      title: shortTitle(t.title),
      author: t.author || r?.author || "",
      gutenberg: t.gutenberg,
      librivox: r?.librivox,
      cover: shelfCovers.get(`g${t.gutenberg}`) ?? (r ? shelfCovers.get(`l${r.librivox}`) : undefined),
    };
  });
}
