import "server-only";
import type { ArticleState, Feed, UserState } from "./types";
import { readFresh, save } from "./storage";

// Everything that changes as you read: positions, archive, highlights and feeds.
// One small JSON file, read fresh on every request and merged before each write.

const PATH = "user/state.json";
const empty = (): UserState => ({ articles: {}, feeds: [] });

export async function readState(): Promise<UserState> {
  const raw = await readFresh(PATH);
  if (!raw) return empty();
  try {
    const data = JSON.parse(raw) as Partial<UserState>;
    return { articles: data.articles ?? {}, feeds: data.feeds ?? [] };
  } catch {
    return empty();
  }
}

async function writeState(state: UserState) {
  await save(PATH, JSON.stringify(state), "application/json", 60);
}

export async function patchArticle(id: string, patch: Partial<ArticleState> | null) {
  const state = await readState();
  if (patch === null) {
    delete state.articles[id];
  } else {
    const current = state.articles[id] ?? {};
    state.articles[id] = { ...current, ...patch, updatedAt: new Date().toISOString() };
  }
  await writeState(state);
  return state.articles[id] ?? null;
}

export async function setFeeds(update: (feeds: Feed[]) => Feed[]) {
  const state = await readState();
  state.feeds = update(state.feeds);
  await writeState(state);
  return state.feeds;
}
