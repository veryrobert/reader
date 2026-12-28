import "server-only";
import { parseHTML } from "linkedom";
import { linksIn, newId } from "./extract";
import type { Article, Block } from "./types";

// A Hacker News discussion: the post, then its comments as a thread. The official API gives the post
// and the order HN ranks the top comments in; Algolia's gives the whole tree in one request.

const MAX_COMMENTS = 300;
const MAX_DEPTH = 6;

type FbItem = { id: number; by?: string; title?: string; url?: string; text?: string; score?: number; time?: number; kids?: number[]; descendants?: number; dead?: boolean; deleted?: boolean };
type AlgItem = { id: number; author?: string | null; text?: string | null; created_at?: string; children?: AlgItem[] };

export const hnItemId = (url: string) => {
  try {
    const u = new URL(url);
    return /(^|\.)news\.ycombinator\.com$/.test(u.hostname) && u.pathname === "/item" ? Number(u.searchParams.get("id")) || null : null;
  } catch {
    return null;
  }
};

const getJson = <T>(url: string) =>
  fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(10_000) })
    .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
    .catch(() => null);

/** "https://news.ycombinator.com/item?id=51079241" → "HN thread 51079241"; long addresses shortened. */
function shortLabel(href: string) {
  try {
    const u = new URL(href);
    const id = hnItemId(href);
    if (id) return `HN thread ${id}`;
    const host = u.hostname.replace(/^www\./, "");
    const path = decodeURIComponent(u.pathname + u.search).replace(/\/$/, "");
    return path.length > 28 ? `${host}${path.slice(0, 26)}…` : `${host}${path}`;
  } catch {
    return href;
  }
}

/** HN's comment HTML ("one<p>two<pre><code>…") as paragraphs, with links kept and bare addresses shortened. */
function paragraphs(html: string, base: Omit<Block, "type" | "text">): Block[] {
  const out: Block[] = [];
  for (const chunk of html.split(/<p>/i)) {
    const { document } = parseHTML(`<div>${chunk}</div>`);
    const div = document.querySelector("div")!;
    const code: Block[] = [];
    for (const pre of div.querySelectorAll("pre")) {
      const t = (pre.textContent ?? "").replace(/\n+$/, "");
      pre.remove();
      if (t) code.push({ ...base, type: "pre", text: t });
    }
    for (const a of div.querySelectorAll("a[href]")) {
      const label = (a.textContent ?? "").trim();
      if (/^https?:\/\//.test(label)) a.textContent = shortLabel(a.getAttribute("href") ?? label);
    }
    const text = (div.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) {
      const links = linksIn(div, text, "https://news.ycombinator.com/");
      out.push({ ...base, type: "p", text, ...(links.length ? { links } : {}) });
    }
    out.push(...code);
  }
  return out;
}

export async function hackerNewsArticle(url: string): Promise<Article | null> {
  const id = hnItemId(url);
  if (!id) return null;
  const [story, tree] = await Promise.all([
    getJson<FbItem>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`),
    getJson<AlgItem>(`https://hn.algolia.com/api/v1/items/${id}`),
  ]);
  if (!story && !tree) return null;
  const blocks: Block[] = [];

  // A link post: the article it's about, first.
  if (story?.url) {
    const host = new URL(story.url).hostname.replace(/^www\./, "");
    const text = `Article on ${host}`;
    blocks.push({ type: "p", text, links: [{ start: 0, end: text.length, href: story.url }] });
  }
  const body = story?.text ?? (tree as AlgItem & { text?: string } | null)?.text ?? "";
  if (body) blocks.push(...paragraphs(body, {}));

  // Comments, in HN's order at the top level, threaded below.
  let count = 0;
  const top = tree?.children ?? [];
  const rank = new Map((story?.kids ?? []).map((k, i) => [k, i]));
  top.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  const comments: Block[] = [];
  const walk = (c: AlgItem, depth: number) => {
    if (count >= MAX_COMMENTS) return;
    if (c.text && c.author) {
      count++;
      const parts = paragraphs(c.text, { comment: { depth: Math.min(depth, MAX_DEPTH) } });
      if (parts[0]) parts[0] = { ...parts[0], comment: { depth: Math.min(depth, MAX_DEPTH), by: c.author, at: c.created_at } };
      comments.push(...parts);
    }
    for (const k of c.children ?? []) walk(k, c.text && c.author ? depth + 1 : depth);
  };
  for (const c of top) walk(c, 0);
  if (comments.length) {
    const total = story?.descendants ?? count;
    blocks.push({ type: "h", text: `${total} comment${total === 1 ? "" : "s"}`, level: 2 });
    blocks.push(...comments);
  }
  if (!blocks.length) blocks.push({ type: "p", text: "No text or comments yet." });

  const wordCount = blocks.reduce((n, b) => n + b.text.split(/\s+/).length, 0);
  return {
    id: newId(),
    url: `https://news.ycombinator.com/item?id=${id}`,
    title: (story?.title ?? "Hacker News").slice(0, 300),
    site: "Hacker News",
    domain: "news.ycombinator.com",
    author: story?.by,
    published: story?.time ? new Date(story.time * 1000).toISOString() : tree?.created_at,
    description: story?.score ? `${story.score} points` : undefined,
    wordCount,
    minutes: Math.max(1, Math.round(wordCount / 230)),
    savedAt: new Date().toISOString(),
    blocks,
  };
}
