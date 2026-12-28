// Re-checks every feed in the native app's source directory (apple/Directory/sources.json).
//   NODE_USE_ENV_PROXY=1 node scripts/check-directory.mts          report only
//   NODE_USE_ENV_PROXY=1 node scripts/check-directory.mts --write  save results and drop dead feeds
//
// A source is "ok" when its feed answers with RSS, Atom or JSON Feed. It's dropped only when the server
// answers and says the feed isn't there (404 or 410) or sends something that isn't a feed. When there's
// no answer, or the answer is a refusal (401, 403, 429, 5xx, a proxy that won't connect, a timeout),
// the source stays, marked "unchecked", since that says nothing about the feed.
import { readFileSync, writeFileSync } from "node:fs";
import { isFeed } from "../lib/feedfinder.ts";

type Source = {
  id: string;
  name: string;
  kind: "writer" | "site" | "podcast" | "channel";
  feed: string;
  site?: string;
  interests: string[];
  description: string;
  check: "ok" | "unchecked";
  checkedAt?: string;
};
type Directory = { version: number; updatedAt: string; interests: { id: string; label: string }[]; sources: Source[] };

const FILE = new URL("../apple/Directory/sources.json", import.meta.url);
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const write = process.argv.includes("--write");
const dir = JSON.parse(readFileSync(FILE, "utf8")) as Directory;

type Result = { verdict: "ok" | "dead" | "unchecked"; why: string };

async function check(url: string): Promise<Result> {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, */*;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404 || res.status === 410) return { verdict: "dead", why: String(res.status) };
    if (!res.ok) return { verdict: "unchecked", why: String(res.status) };
    const body = await res.text();
    return isFeed(body, res.headers.get("content-type") ?? "") ? { verdict: "ok", why: "feed" } : { verdict: "dead", why: "not a feed" };
  } catch (e) {
    return { verdict: "unchecked", why: (e as Error).message };
  }
}

const results = new Map<string, Result>();
let next = 0;
await Promise.all(
  Array.from({ length: 16 }, async () => {
    while (next < dir.sources.length) {
      const s = dir.sources[next++];
      results.set(s.id, await check(s.feed));
    }
  }),
);

const now = new Date().toISOString();
const dead = dir.sources.filter((s) => results.get(s.id)?.verdict === "dead");
const counts = { ok: 0, dead: dead.length, unchecked: 0 };
for (const s of dir.sources) {
  const r = results.get(s.id)!;
  if (r.verdict === "ok") {
    counts.ok++;
    s.check = "ok";
    s.checkedAt = now;
  } else if (r.verdict === "unchecked") {
    counts.unchecked++;
    // A feed that worked before keeps its last good check.
    if (!s.checkedAt) s.check = "unchecked";
  }
}
for (const s of dead) console.log(`dead  ${s.name}  ${s.feed}  (${results.get(s.id)!.why})`);
console.log(`${counts.ok} ok, ${counts.dead} dead, ${counts.unchecked} unchecked, of ${dir.sources.length}`);

if (write) {
  dir.sources = dir.sources.filter((s) => results.get(s.id)?.verdict !== "dead");
  dir.updatedAt = now;
  writeFileSync(FILE, JSON.stringify(dir, null, 1) + "\n");
  console.log(`Saved ${dir.sources.length} sources.`);
}
