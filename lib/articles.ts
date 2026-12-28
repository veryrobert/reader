import "server-only";
import type { Article, ArticleMeta } from "./types";
import { sameUrl } from "./urls";
import { save, readText, readStored, listPaths, readDoc, remove, removeAudio, removePrefix, updateDoc } from "./storage";

const validId = (id: string) => /^[a-z0-9]{6,24}$/.test(id);

// The list of your articles (without their text) is one file, state/library.json, so loading the library is
// a single storage read rather than a listing and a read per article. It's filled once from the older
// meta/ files.
const LIBRARY = "state/library.json";

export async function saveArticle(article: Article) {
  const { blocks: _blocks, ...meta } = article;
  const raw = JSON.stringify(article);
  await save(`articles/${article.id}.json`, raw, "application/json");
  // A re-save (a recording added to a book) replaces what a warm server remembers.
  recent.delete(article.id);
  remember(article.id, raw);
  await updateDoc<ArticleMeta[]>(LIBRARY, oldList, (list) => {
    const i = list.findIndex((m) => m.id === meta.id);
    if (i >= 0) list[i] = meta;
    else list.push(meta);
  });
}

// A warm server keeps the last few articles in memory, as parsed objects and as the text it sends.
const recent = new Map<string, Article>();
const recentRaw = new Map<string, string>();
function remember(id: string, raw: string) {
  recentRaw.delete(id);
  recentRaw.set(id, raw);
  if (recentRaw.size > 40) recentRaw.delete(recentRaw.keys().next().value!);
}

/** An article as stored, without parsing it and writing it out again. */
export async function getArticleJson(id: string): Promise<string | null> {
  if (!validId(id)) return null;
  const hit = recentRaw.get(id);
  if (hit) return hit;
  const raw = await readText(`articles/${id}.json`);
  if (raw) remember(id, raw);
  return raw;
}

export async function getArticle(id: string): Promise<Article | null> {
  if (!validId(id)) return null;
  const hit = recent.get(id);
  if (hit) return hit;
  const raw = await readText(`articles/${id}.json`);
  if (!raw) return null;
  const article = JSON.parse(raw) as Article;
  recent.set(id, article);
  if (recent.size > 40) recent.delete(recent.keys().next().value!);
  return article;
}

export async function listArticles(): Promise<ArticleMeta[]> {
  const { text } = await readDoc(LIBRARY);
  const list = text ? (JSON.parse(text) as ArticleMeta[]) : await updateDoc<ArticleMeta[]>(LIBRARY, oldList, () => {});
  return dedupe(list);
}

/** The list as the older layout had it: a file per article in meta/. */
async function oldList(): Promise<ArticleMeta[]> {
  const items = await listPaths("meta/");
  const metas = await Promise.all(
    items
      .filter((i) => i.pathname.endsWith(".json"))
      .map(async (i) => {
        const raw = await readStored(i);
        try {
          return raw ? (JSON.parse(raw) as ArticleMeta) : null;
        } catch {
          return null;
        }
      }),
  );
  return metas.filter((m): m is ArticleMeta => Boolean(m));
}

/** The same page saved twice shows once: the first copy, which holds your place and highlights. Newest first. */
function dedupe(metas: ArticleMeta[]): ArticleMeta[] {
  const seen = new Set<string>();
  return [...metas]
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
    .filter((m) => {
      const key = m.url ? sameUrl(m.url) : m.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .reverse();
}

/** An article already saved from this link, if there is one. */
export async function findSaved(url: string): Promise<ArticleMeta | null> {
  const key = sameUrl(url);
  return (await listArticles()).find((m) => m.url && sameUrl(m.url) === key) ?? null;
}

export async function deleteArticle(id: string) {
  recent.delete(id);
  recentRaw.delete(id);
  if (!validId(id)) return;
  await updateDoc<ArticleMeta[]>(LIBRARY, oldList, (list) => {
    const i = list.findIndex((m) => m.id === id);
    if (i >= 0) list.splice(i, 1);
  });
  await Promise.all([
    remove(`articles/${id}.json`),
    remove(`meta/${id}.json`),
    remove(`links/${id}.json`),
    remove(`images/${id}.jpg`),
    removeAudio(`audio/${id}/`),
    removePrefix(`timings/${id}/`),
  ]);
}

export { validId };
