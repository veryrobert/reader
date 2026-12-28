// Writes lib/library/details.json: kind, era and length for every book on the Library's shelves, so
// filtering the shelves needs no catalogue lookups. Run after changing shelves.json:
//   npx tsx --conditions=react-server scripts/book-details.mts
import { writeFileSync } from "node:fs";
import { SHELVES } from "../lib/library/index.ts";
import { fetchDetails } from "../lib/library/details.ts";

const ids = [...new Set(SHELVES.flatMap((s) => (s.books ?? []).map((b) => b.gutenberg)).filter((n): n is number => Boolean(n)))];
const out: Record<number, unknown> = {};
for (let i = 0; i < ids.length; i += 8)
  await Promise.all(ids.slice(i, i + 8).map(async (id) => (out[id] = await fetchDetails(id))));
writeFileSync(new URL("../lib/library/details.json", import.meta.url), JSON.stringify(out, null, 0) + "\n");
console.log(`${ids.length} books`);
