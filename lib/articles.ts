import "server-only";
import type { Article, ArticleMeta } from "./types";
import { save, readText, readStored, listPaths, remove, removePrefix } from "./storage";

const validId = (id: string) => /^[a-z0-9]{6,24}$/.test(id);

export async function saveArticle(article: Article) {
  const { blocks: _blocks, ...meta } = article;
  await save(`articles/${article.id}.json`, JSON.stringify(article), "application/json");
  await save(`meta/${article.id}.json`, JSON.stringify(meta), "application/json");
}

export async function getArticle(id: string): Promise<Article | null> {
  if (!validId(id)) return null;
  const raw = await readText(`articles/${id}.json`);
  return raw ? (JSON.parse(raw) as Article) : null;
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
  return metas
    .filter((m): m is ArticleMeta => Boolean(m))
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteArticle(id: string) {
  if (!validId(id)) return;
  await Promise.all([
    remove(`articles/${id}.json`),
    remove(`meta/${id}.json`),
    removePrefix(`audio/${id}/`),
  ]);
}

export { validId };
