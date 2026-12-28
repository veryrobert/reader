import "server-only";
import { createHash } from "node:crypto";
import { listArticles } from "./articles";
import { loadFeed } from "./feeds";
import { readFresh, save } from "./storage";
import { readState } from "./state";
import { sameUrl } from "./urls";
import type { ArticleMeta, DiscoverPick } from "./types";

// Discover: articles, videos and episodes you haven't saved, ranked by how close they are to what you read,
// with the latest in AI, the news, Hacker News and history in sections of their own.
//
// The pool is the recent posts from your own feeds plus a set of long-form sources you don't follow.
// Your taste is what you've saved, weighted up by what you finished and highlighted and by how
// recently you saved it. Each candidate's title and summary are compared with that, word by word
// (TF-IDF, worked out here, so it costs nothing), and the closest come first, a few to a source,
// with a couple of wildcards so it doesn't only ever show more of the same. It's rebuilt every morning,
// when you open it and it's more than four hours old, and whenever you pull to refresh. Each build
// remembers when it first showed each piece, and a piece sinks the longer it has been shown, so the
// same ones don't sit at the top day after day.

/** Long-form sources outside your feeds. */
const SOURCES = [
  "https://longreads.com/feed/",
  "https://www.noemamag.com/feed/",
  "https://asteriskmag.com/feed",
  "https://www.quantamagazine.org/feed/",
  "https://www.theatlantic.com/feed/channel/ideas/",
  "https://knowablemagazine.org/rss",
  "https://www.vox.com/rss/the-highlight/index.xml",
  "https://restofworld.org/feed/latest/",
  "https://www.lrb.co.uk/feeds/rss",
  "https://www.construction-physics.com/feed",
  "https://www.programmablemutter.com/feed",
  "https://www.oneusefulthing.org/feed",
  "https://importai.substack.com/feed",
  "https://www.interconnects.ai/feed",
];

const yt = (channel: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`;

/**
 * Sections that aren't picked by taste alone. The news is simply the latest, a few from each paper;
 * Hacker News and history are the closest to what you read from their own sources. History mixes
 * lectures (YouTube) and podcasts with articles, and goes back further, since a lecture doesn't date.
 */
/** Words that mark a piece as being about AI, for feeds that write about other things too. */
const ABOUT_AI = /\b(AI|A\.I\.)\b|\b(LLMs?|GPT[-\w.]*|Claude|Anthropic|OpenAI|Gemini|DeepMind|ChatGPT|chatbots?|Copilot|Codex|Llama|Mistral|machine learning|neural|language models?|AI agents?|transformers?|fine-tun\w*|inference|embeddings?|prompt\w*)\b/i;

const GROUPS: {
  id: string;
  sources: string[];
  take: number;
  latest?: boolean;
  maxDays: number;
  perSource: number;
  /** For these sources, only pieces that match; the rest go to the general picks. */
  only?: { sources: string[]; match: RegExp };
}[] = [
  {
    // The newest in AI: the labs' own news, the trade press, and what's doing well on Hacker News.
    id: "ai-news",
    sources: [
      "https://simonwillison.net/atom/everything/",
      "https://techcrunch.com/category/artificial-intelligence/feed/",
      "https://www.technologyreview.com/topic/artificial-intelligence/feed",
      "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
      "https://arstechnica.com/ai/feed/",
      "https://openai.com/news/rss.xml",
      "https://deepmind.google/blog/rss.xml",
      "https://huggingface.co/blog/feed.xml",
      "https://hnrss.org/newest?q=AI+OR+LLM+OR+Claude+OR+OpenAI+OR+Anthropic+OR+Gemini&points=100",
    ],
    take: 12,
    latest: true,
    maxDays: 3,
    perSource: 3,
    // The labs only write about AI; the others don't always.
    only: {
      sources: [
        "https://simonwillison.net/atom/everything/",
        "https://techcrunch.com/category/artificial-intelligence/feed/",
        "https://www.technologyreview.com/topic/artificial-intelligence/feed",
        "https://hnrss.org/newest?q=AI+OR+LLM+OR+Claude+OR+OpenAI+OR+Anthropic+OR+Gemini&points=100",
      ],
      match: ABOUT_AI,
    },
  },
  {
    id: "irish-news",
    sources: [
      "https://www.rte.ie/feeds/rss/?index=/news/",
      "https://www.irishtimes.com/arc/outboundfeeds/feed-irish-news/?outputType=xml",
      "https://www.thejournal.ie/feed/",
    ],
    take: 10,
    latest: true,
    maxDays: 2,
    perSource: 4,
  },
  {
    id: "world-news",
    sources: [
      // The New York Times turns away apps like this one, so its stories couldn't be opened here.
      "https://www.theguardian.com/world/rss",
      "https://feeds.bbci.co.uk/news/world/rss.xml",
      "https://www.aljazeera.com/xml/rss/all.xml",
      "https://feeds.npr.org/1004/rss.xml",
    ],
    take: 10,
    latest: true,
    maxDays: 2,
    perSource: 3,
  },
  { id: "hacker-news", sources: ["https://hnrss.org/best"], take: 8, maxDays: 10, perSource: 8 },
  {
    id: "history",
    sources: [
      yt("UC1t6kKXoBvjdr8m9KJ2Fx7A"), // Gresham College lectures
      yt("UCT6Y5JJPKe_JDMivpKgVXew"), // Fall of Civilizations
      yt("UCZwU2G-KVl-P-O-B35chZOQ"), // History Hit
      "https://podcasts.files.bbci.co.uk/b006qykl.rss", // In Our Time
      "https://feeds.megaphone.fm/GLT4787413333", // The Rest Is History
      "https://feeds.feedburner.com/dancarlin/history?format=xml", // Hardcore History
      "https://www.historyextra.com/feed/",
      "https://publicdomainreview.org/rss.xml",
    ],
    take: 12,
    maxDays: 365,
    perSource: 2,
  },
];
/** Names for feeds whose own titles don't say who they are. */
const NAMES: Record<string, string> = {
  "https://www.rte.ie/feeds/rss/?index=/news/": "RTÉ News",
  "https://www.irishtimes.com/arc/outboundfeeds/feed-irish-news/?outputType=xml": "The Irish Times",
  "https://www.thejournal.ie/feed/": "TheJournal.ie",
  "https://www.aljazeera.com/xml/rss/all.xml": "Al Jazeera",
  "https://feeds.npr.org/1004/rss.xml": "NPR",
  "https://www.theguardian.com/world/rss": "The Guardian",
  "https://feeds.bbci.co.uk/news/world/rss.xml": "BBC News",
  "https://hnrss.org/best": "Hacker News",
  "https://hnrss.org/newest?q=AI+OR+LLM+OR+Claude+OR+OpenAI+OR+Anthropic+OR+Gemini&points=100": "Hacker News",
  "https://techcrunch.com/category/artificial-intelligence/feed/": "TechCrunch",
  "https://www.technologyreview.com/topic/artificial-intelligence/feed": "MIT Technology Review",
  "https://huggingface.co/blog/feed.xml": "Hugging Face",
  "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml": "The Verge",
  "https://arstechnica.com/ai/feed/": "Ars Technica",
  "https://podcasts.files.bbci.co.uk/b006qykl.rss": "In Our Time",
};
const GROUP_OF = new Map(GROUPS.flatMap((g) => g.sources.map((u) => [u, g] as const)));

const FILE = "state/discover.json";
const HIDDEN = "state/discover-hidden.json";
const MAX_AGE_DAYS = 45;
const PICKS = 42;
const PER_SOURCE = 4;

/** How long a shown piece keeps half its score; after a few of these it gives way to new ones. */
const SHOWN_HALF_LIFE_DAYS = 1.5;
/** Pull to refresh counts what's on screen as shown this long ago, an eighth of its score. */
const SEEN_ON_REFRESH_DAYS = 4.5;
/** How long a piece is remembered as shown once it has left the pool, so it doesn't come straight back. */
const SHOWN_KEEP_DAYS = 30;

export type Discover = {
  builtAt: string;
  picks: DiscoverPick[];
  basedOn: number;
  /** When each piece was first shown, by its link. */
  shown?: Record<string, string>;
};

export async function readDiscover(): Promise<Discover | null> {
  const raw = await readFresh(FILE).catch(() => null);
  try {
    return raw ? (JSON.parse(raw) as Discover) : null;
  } catch {
    return null;
  }
}

export async function hideFromDiscover(url: string) {
  const hidden = await readHidden();
  hidden.add(sameUrl(url));
  await save(HIDDEN, JSON.stringify({ urls: [...hidden].slice(-2000) }), "application/json", 60);
  const current = await readDiscover();
  if (current) {
    const picks = current.picks.filter((p) => sameUrl(p.url) !== sameUrl(url));
    await save(FILE, JSON.stringify({ ...current, picks }), "application/json", 60);
  }
}

async function readHidden(): Promise<Set<string>> {
  const raw = await readFresh(HIDDEN).catch(() => null);
  try {
    return new Set(raw ? ((JSON.parse(raw) as { urls?: string[] }).urls ?? []) : []);
  } catch {
    return new Set();
  }
}

// ---- Words -----------------------------------------------------------------------------------

const STOP = new Set(
  "the and for are but not you all any can had her was one our out day get has him his how man new now old see two way who boy did its let put say she too use that with have this will your from they know want been good much some time very when come here just like long make many more only over such take than them well were what into year also back after first then most even made people about would there their which could other these those because while where being every through should still might under again never often since between without within across around before during against among upon both each own same just whether however yet said says say just via more most less least lot lots really thing things make makes made way ways new news week weeks today year years month months part show shows".split(
    " ",
  ),
);

function words(text: string): string[] {
  return (text.toLowerCase().normalize("NFKD").match(/[a-z][a-z'-]{2,}/g) ?? [])
    .map((w) => w.replace(/'s$/, "").replace(/(ies)$/, "y").replace(/(?<=[a-z]{4})s$/, ""))
    .filter((w) => !STOP.has(w) && w.length > 2);
}

type Vec = Map<string, number>;

function tf(text: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of words(text)) m.set(w, (m.get(w) ?? 0) + 1);
  return m;
}

function weigh(counts: Map<string, number>, idf: Map<string, number>): Vec {
  const v: Vec = new Map();
  let norm = 0;
  for (const [w, c] of counts) {
    const x = (1 + Math.log(c)) * (idf.get(w) ?? 0);
    if (x > 0) {
      v.set(w, x);
      norm += x * x;
    }
  }
  norm = Math.sqrt(norm) || 1;
  for (const [w, x] of v) v.set(w, x / norm);
  return v;
}

function dot(a: Vec, b: Vec) {
  let s = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [w, x] of small) s += x * (big.get(w) ?? 0);
  return s;
}

// ---- Build -----------------------------------------------------------------------------------

type Candidate = Omit<DiscoverPick, "match" | "because" | "wildcard" | "fixed"> & { text: string; loose?: boolean };

/**
 * Build the picks. With `again` (pull to refresh), what's on screen now counts as long seen, so the
 * rebuild brings in other pieces instead of reshuffling the same ones. The news and the latest in AI
 * are by date and stay as they are.
 */
export async function buildDiscover({ fresh = false, again = false } = {}): Promise<Discover> {
  const [articles, state, hidden, previous] = await Promise.all([listArticles(), readState(), readHidden(), readDiscover()]);
  const feeds = state.feeds;
  const saved = new Set(articles.map((a) => sameUrl(a.url)));

  // What you read, and how much each piece counts.
  const now = Date.now();
  const taste = articles
    .filter((a) => a.url.startsWith("http"))
    .map((a) => {
      const s = state.articles[a.id];
      const highlights = s?.highlights ?? [];
      let weight = 1;
      if (s?.finishedAt) weight += 1.5;
      else if ((s?.progress ?? 0) > 0.4) weight += 0.8;
      weight += Math.min(3, highlights.length * 0.6);
      const days = (now - Date.parse(a.savedAt)) / 86_400_000;
      weight *= Math.pow(0.5, Math.max(0, days) / 90); // half as much every three months
      const text = [a.title, a.title, a.description ?? "", a.site, ...highlights.map((h) => h.text)].join(" ");
      return { article: a, weight, text };
    });

  // When each piece was first shown. Picks from builds before this was kept count from that build.
  const shown: Record<string, string> = { ...previous?.shown };
  for (const p of previous?.picks ?? []) shown[sameUrl(p.url)] ??= previous!.builtAt;
  if (again) {
    const long = new Date(now - SEEN_ON_REFRESH_DAYS * 86_400_000).toISOString();
    for (const p of previous?.picks ?? []) {
      const k = sameUrl(p.url);
      if (!p.fixed && shown[k] > long) shown[k] = long;
    }
  }

  const pool = new Set<string>();
  const picks = await pick({ taste, feedUrls: feeds.map((f) => f.url), exclude: new Set([...saved, ...hidden]), fresh, shown, pool });

  const builtAt = new Date().toISOString();
  const keep: Record<string, string> = {};
  // Kept while it could still be picked (history goes back a year), and for a month after.
  for (const [k, at] of Object.entries(shown)) if (pool.has(k) || now - Date.parse(at) < SHOWN_KEEP_DAYS * 86_400_000) keep[k] = at;
  for (const p of picks) keep[sameUrl(p.url)] ??= builtAt;
  const result: Discover = { builtAt, picks, basedOn: taste.length, shown: keep };
  await save(FILE, JSON.stringify(result), "application/json", 60);
  return result;
}

type Taste = { article: { title: string }; weight: number; text: string };

/** Gather the pool and rank it against a reader's taste. */
export async function pick({
  taste,
  feedUrls,
  exclude,
  fresh = false,
  shown = {},
  pool,
}: {
  taste: Taste[];
  feedUrls: string[];
  exclude: Set<string>;
  fresh?: boolean;
  /** When each piece was first shown, by its link: the longer, the further it sinks. */
  shown?: Record<string, string>;
  /** Filled with every piece that could be picked this time, by its link. */
  pool?: Set<string>;
}): Promise<DiscoverPick[]> {
  const now = Date.now();
  const feeds = feedUrls.map((url) => ({ url }));
  // The pool: your feeds' recent posts and the wider sources.
  const sources = [...new Set([...feedUrls, ...SOURCES, ...GROUPS.flatMap((g) => g.sources)])];
  const loaded = await Promise.allSettled(sources.map((u) => loadFeed(u, { fresh })));
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  loaded.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    const feed = r.value;
    let site = NAMES[sources[i]] ?? feed.title;
    try {
      site = site || new URL(feed.site || sources[i]).hostname.replace(/^www\./, "");
    } catch {}
    const group = GROUP_OF.get(sources[i]);
    for (const it of feed.items.slice(0, group?.latest ? 40 : 25)) {
      if (!it.url?.startsWith("http")) continue;
      const key = sameUrl(it.url);
      if (seen.has(key) || exclude.has(key)) continue;
      const text = `${it.title} ${it.title} ${it.summary ?? ""}`;
      // Off the group's subject: it's judged as one of the general picks instead.
      const loose = Boolean(group?.only?.sources.includes(sources[i]) && !group.only.match.test(text));
      const rules = loose ? undefined : group;
      const published = it.published && !Number.isNaN(Date.parse(it.published)) ? Date.parse(it.published) : 0;
      if (published && now - published > (rules?.maxDays ?? MAX_AGE_DAYS) * 86_400_000) continue;
      if (rules?.latest && !published) continue;
      // Episodes under 20 minutes are trailers and bonus clips.
      if (it.audio && it.duration && it.duration < 20 * 60) continue;
      seen.add(key);
      pool?.add(key);
      candidates.push({
        url: it.url,
        title: it.title,
        site: site || "",
        source: sources[i],
        summary: it.summary,
        image: it.image,
        published: it.published,
        yours: feeds.some((f) => f.url === sources[i]),
        video: it.video,
        audio: it.audio,
        duration: it.duration,
        description: it.description,
        text,
        loose,
      });
    }
  });

  // Word weights across everything, then each piece as a vector.
  const docs = [...taste.map((t) => tf(t.text)), ...candidates.map((c) => tf(c.text))];
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = new Map<string, number>();
  for (const [w, n] of df) idf.set(w, Math.log((docs.length + 1) / (n + 0.5)));

  const tasteVecs = taste.map((t, i) => ({ ...t, vec: weigh(docs[i], idf) }));
  const profile: Vec = new Map();
  for (const t of tasteVecs) for (const [w, x] of t.vec) profile.set(w, (profile.get(w) ?? 0) + x * t.weight);
  let norm = 0;
  for (const x of profile.values()) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  for (const [w, x] of profile) profile.set(w, x / norm);

  const scored = candidates.map((c, i) => {
    const vec = weigh(docs[taste.length + i], idf);
    let score = dot(vec, profile);
    // Fresh pieces and ones from your own feeds get a little lift.
    const age = c.published ? (now - Date.parse(c.published)) / 86_400_000 : 20;
    score *= 1 + Math.max(0, 0.25 - age * 0.01) + (c.yours ? 0.1 : 0);
    const raw = score; // what the match shows: how close it is, however long it's been shown
    // Shown before: half as much every day and a half since it was first shown.
    const seenAt = shown[sameUrl(c.url)];
    if (seenAt) score *= Math.pow(0.5, Math.max(0, now - Date.parse(seenAt)) / 86_400_000 / SHOWN_HALF_LIFE_DAYS);
    // The piece of yours it's most like, to say why it's here.
    let best: { title: string } | null = null;
    let bestScore = 0.06;
    for (const t of tasteVecs) {
      const d = dot(vec, t.vec);
      if (d > bestScore) {
        bestScore = d;
        best = t.article;
      }
    }
    return { c, score, raw, because: best?.title };
  });
  scored.sort((a, b) => b.score - a.score);

  // The fixed sections take their own sources' pieces: the latest news, the closest of the rest.
  const picks: DiscoverPick[] = [];
  const grouped = new Set<string>();
  const topRaw = Math.max(0, ...scored.map((x) => x.raw)) || 1;
  for (const g of GROUPS) {
    const mine = scored.filter((s) => g.sources.includes(s.c.source) && !s.c.loose && !grouped.has(s.c.url));
    if (g.latest) mine.sort((a, b) => Date.parse(b.c.published ?? "0") - Date.parse(a.c.published ?? "0"));
    const per = new Map<string, number>();
    let n = 0;
    for (const s of mine) {
      if (n >= g.take) break;
      const k = per.get(s.c.source) ?? 0;
      if (k >= g.perSource) continue;
      per.set(s.c.source, k + 1);
      grouped.add(s.c.url);
      n++;
      picks.push({ ...toPick(s, topRaw), theme: g.id, fixed: g.latest || undefined, because: g.latest ? undefined : s.because });
    }
  }
  const general = scored.filter((s) => !GROUP_OF.has(s.c.source) || s.c.loose || (s.c.yours && !grouped.has(s.c.url)));

  // From the rest, a few per source, the closest first, then wildcards from further down.
  const top = Math.max(0, ...general.map((s) => s.raw)) || 1;
  const perSource = new Map<string, number>();
  const chosen: DiscoverPick[] = [];
  const rest: typeof scored = [];
  for (const s of general) {
    const n = perSource.get(s.c.source) ?? 0;
    if (chosen.length < PICKS - 4 && n < PER_SOURCE) {
      perSource.set(s.c.source, n + 1);
      chosen.push(toPick(s, top));
    } else rest.push(s);
  }
  const wild = rest.filter((s) => !chosen.some((p) => p.source === s.c.source));
  for (let k = 0; k < 4 && wild.length; k++) {
    const s = wild.splice(Math.floor(Math.random() * Math.min(wild.length, 30)), 1)[0];
    chosen.push({ ...toPick(s, top), wildcard: true, because: undefined });
  }
  // The first card is the big one, so lead with a piece that has a picture.
  const lead = chosen.findIndex((p) => p.image && !p.wildcard);
  if (lead > 0 && lead < 4) chosen.unshift(...chosen.splice(lead, 1));

  return [...chosen, ...picks];
}

// ---- Themes ----------------------------------------------------------------------------------
// Picks are grouped into sections by subject. A piece goes in the theme whose words it uses most;
// failing that, the one its source usually writes about.

const THEMES: { id: string; name: string; words: string[] }[] = [
  { id: "ai", name: "AI and technology", words: ["ai", "model", "llm", "openai", "anthropic", "claude", "gpt", "gemini", "machine", "learning", "software", "code", "coding", "computer", "chip", "data", "algorithm", "robot", "internet", "tech", "technology", "startup", "agent", "neural", "silicon", "app", "programming", "developer", "open-source", "benchmark"] },
  { id: "science", name: "Science and nature", words: ["science", "scientist", "physic", "biology", "quantum", "math", "mathematic", "mathematician", "universe", "climate", "specy", "brain", "evolution", "cell", "ocean", "planet", "space", "earth", "energy", "gene", "dna", "particle", "ice", "earthquake", "fossil", "animal", "plant", "virus"] },
  { id: "society", name: "Politics and society", words: ["politic", "political", "government", "election", "policy", "war", "democracy", "law", "economy", "economic", "power", "state", "public", "labour", "labor", "migration", "city", "housing", "trade", "tariff", "country", "president", "minister", "court", "money", "market", "worker"] },
  { id: "culture", name: "Books and culture", words: ["book", "novel", "poetry", "poem", "poet", "art", "artist", "film", "music", "writer", "writing", "reading", "literature", "culture", "museum", "painting", "song", "theatre", "story", "author", "library", "translation"] },
  { id: "history", name: "History", words: ["history", "historian", "century", "ancient", "medieval", "empire", "archive", "victorian", "war", "revolution", "civilization", "civilisation", "past"] },
  { id: "design", name: "Design and making", words: ["design", "designer", "architecture", "architect", "building", "craft", "typography", "making", "infrastructure", "construction", "engineering", "manufacturing", "factory", "material", "industry", "tool"] },
  { id: "life", name: "Life and mind", words: ["life", "death", "love", "family", "grief", "memory", "mind", "psychology", "happiness", "health", "body", "sleep", "attention", "friendship", "childhood", "parent", "loneliness", "meaning", "faith"] },
];
const SOURCE_THEME: Record<string, string> = {
  "quantamagazine.org": "science",
  "knowablemagazine.org": "science",
  "construction-physics.com": "design",
  "publicdomainreview.org": "history",
  "lrb.co.uk": "culture",
  "longreads.com": "culture",
  "restofworld.org": "society",
  "programmablemutter.com": "society",
  "interconnects.ai": "ai",
  "importai.substack.com": "ai",
  "oneusefulthing.org": "ai",
  "simonwillison.net": "ai",
};

function themeOf(c: Candidate): string {
  const ws = words(c.text);
  let best = "";
  let most = 0;
  for (const t of THEMES) {
    const n = ws.filter((w) => t.words.includes(w)).length;
    if (n > most) {
      most = n;
      best = t.id;
    }
  }
  if (best && most >= 2) return best;
  let host = "";
  try {
    host = new URL(c.source).hostname.replace(/^www\./, "");
  } catch {}
  return SOURCE_THEME[host] ?? (best || "ideas");
}

function toPick(s: { c: Candidate; raw: number; because?: string }, top: number): DiscoverPick {
  const { text: _t, loose: _l, ...c } = s.c;
  // How close it is, shown as a match: the closest in this set near the top of the range.
  const match = Math.round(55 + 43 * Math.pow(Math.max(0, s.raw) / top, 0.6));
  return { ...c, match, because: s.because, theme: themeOf(s.c) };
}

export const pickId = (url: string) => createHash("sha256").update(sameUrl(url)).digest("hex").slice(0, 12);
