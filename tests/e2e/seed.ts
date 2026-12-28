import fs from "node:fs";
import path from "node:path";
import type { Article, Block } from "../../lib/types";

export const BOOK = { id: "testbook01", title: "The Test Book" };
export const AUDIOBOOK = { id: "testaudio01", title: "The Recorded Book" };
export const ARTICLE = { id: "testarticle01", title: "A long test article" };

const words = (n: number, seed: number) =>
  Array.from({ length: n }, (_, i) => ["the", "river", "ran", "slowly", "past", "houses", "where", "people", "slept"][(i + seed) % 9]).join(" ");
const sentence = (i: number) => `Paragraph ${i}. ${words(90, i)}.`;

function book(): Article {
  const blocks: Block[] = [];
  for (let c = 1; c <= 4; c++) {
    blocks.push({ type: "h", text: `Chapter ${["I", "II", "III", "IV"][c - 1]}`, level: 2 });
    for (let i = 0; i < 40; i++) blocks.push({ type: "p", text: sentence(c * 100 + i) });
  }
  return meta(BOOK.id, BOOK.title, "https://www.gutenberg.org/ebooks/99999999", "gutenberg.org", blocks, { parser: 99 });
}

function audiobook(): Article {
  const b = book();
  const chapters = [1, 2, 3, 4].map((n) => ({ title: `Chapter ${n}`, src: `https://example.com/ch${n}.mp3`, duration: 1200 }));
  return { ...b, id: AUDIOBOOK.id, title: AUDIOBOOK.title, url: "https://www.gutenberg.org/ebooks/99999998", chapters, audio: chapters[0].src };
}

function article(): Article {
  const blocks: Block[] = Array.from({ length: 60 }, (_, i) => ({ type: "p", text: sentence(i) }));
  return meta(ARTICLE.id, ARTICLE.title, "https://example.com/long", "example.com", blocks);
}

function meta(id: string, title: string, url: string, domain: string, blocks: Block[], extra = {}): Article {
  const wordCount = blocks.reduce((n, b) => n + b.text.split(" ").length, 0);
  return { id, title, url, domain, site: domain, author: "A. Writer", wordCount, minutes: Math.ceil(wordCount / 230), savedAt: new Date().toISOString(), blocks, ...extra };
}

export default function seed() {
  const root = path.resolve(".test-data");
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(path.join(root, "articles"), { recursive: true });
  fs.mkdirSync(path.join(root, "state"), { recursive: true });
  const all = [book(), audiobook(), article()];
  for (const a of all) fs.writeFileSync(path.join(root, "articles", `${a.id}.json`), JSON.stringify(a));
  fs.writeFileSync(path.join(root, "state", "library.json"), JSON.stringify(all.map(({ blocks: _b, ...m }) => m)));
  // One highlight in the article, for the Library's list of highlights.
  const highlight = { id: "hl1", block: 2, start: 0, end: 9, text: "Paragraph", createdAt: "2026-01-01T00:00:00.000Z" };
  fs.writeFileSync(
    path.join(root, "state", "user.json"),
    JSON.stringify({ articles: { [ARTICLE.id]: { highlights: [highlight], updatedAt: "2026-01-01T00:00:00.000Z" } }, feeds: [] }),
  );
}
