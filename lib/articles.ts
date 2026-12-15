import "server-only";
import type { Article, ArticleMeta } from "./types";
import { sameUrl } from "./urls";
import { save, readText, readStored, listPaths, remove, removePrefix } from "./storage";

const validId = (id: string) => /^[a-z0-9]{6,24}$/.test(id);

export async function saveArticle(article: Article) {
  const { blocks: _blocks, ...meta } = article;
  await save(`articles/${article.id}.json`, JSON.stringify(article), "application/json");
  await save(`meta/${article.id}.json`, JSON.stringify(meta), "application/json");
}

// Articles never change once saved, so a warm server keeps the last few in memory.
const recent = new Map<string, Article>();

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
  // The same page saved twice shows once: the first copy, which holds your place and highlights.
  const seen = new Set<string>();
  return metas
    .filter((m): m is ArticleMeta => Boolean(m))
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
  if (!validId(id)) return;
  await Promise.all([
    remove(`articles/${id}.json`),
    remove(`meta/${id}.json`),
    removePrefix(`audio/${id}/`),
  ]);
}

export { validId };
