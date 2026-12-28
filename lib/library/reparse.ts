import "server-only";
import type { Article, Block, Highlight } from "../types";
import { getArticle, saveArticle } from "../articles";
import { readState, writeArticle } from "../state";
import { PARSER, gutenbergArticle } from "./sources";

// Books are parsed once, when saved. When the parser improves, a book saved with an older one is parsed
// again the next time it's opened, and your place and highlights are moved to the same words in the new text.

const running = new Set<string>();

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** For each old paragraph, the new paragraph its text now starts in. */
export function mapBlocks(before: Block[], after: Block[]): number[] {
  const text = after.map((b) => norm(b.text));
  const map: number[] = [];
  let from = 0;
  for (const b of before) {
    const probe = norm(b.text).slice(0, 48);
    let found = -1;
    if (probe.length >= 8) {
      // Look ahead first (the text runs in the same order), then anywhere.
      for (let i = from; i < Math.min(text.length, from + 400) && found < 0; i++) if (text[i].includes(probe)) found = i;
      if (found < 0) found = text.findIndex((t) => t.includes(probe));
    }
    if (found >= 0) from = found;
    map.push(found >= 0 ? found : from);
  }
  return map;
}

/** The highlight on the same words in the new text, or null where they can't be found. */
export function moveHighlight(h: Highlight, map: number[], after: Block[]): Highlight | null {
  const near = map[h.block] ?? 0;
  for (const i of [near, near + 1, near - 1, near + 2, near + 3]) {
    const at = after[i]?.text.indexOf(h.text) ?? -1;
    if (at >= 0) return { ...h, block: i, start: at, end: at + h.text.length };
  }
  return null;
}

/** Parses an old book again and saves it, with your place and highlights moved across. */
export async function refreshBook(id: string) {
  if (running.has(id)) return;
  running.add(id);
  try {
    const old = await getArticle(id);
    if (!old || old.domain !== "gutenberg.org" || (old.parser ?? 1) >= PARSER) return;
    const fresh = await gutenbergArticle(old.url);
    if (!fresh) return;
    const map = mapBlocks(old.blocks, fresh.blocks);
    const next: Article = { ...old, blocks: fresh.blocks, wordCount: fresh.wordCount, minutes: fresh.minutes, parser: PARSER };
    const state = (await readState()).articles[id];
    await saveArticle(next);
    if (state && (state.pos !== undefined || state.highlights?.length)) {
      await writeArticle(id, {
        ...state,
        pos: state.pos !== undefined ? (map[state.pos] ?? state.pos) : undefined,
        highlights: state.highlights?.map((h) => moveHighlight(h, map, fresh.blocks)).filter((h): h is Highlight => h !== null),
      });
    }
  } catch {
    // Gutenberg unreachable or the text changed shape: keep the old copy and try another time.
  } finally {
    running.delete(id);
  }
}
