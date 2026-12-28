import fs from "node:fs";
import { librivoxBook, librivoxArticle, librivoxRef } from "/home/user/reader/lib/library/sources.ts";
const OUT = "/tmp/claude-0/s/246891653478/scratchpad/agent-data";
const shelves = JSON.parse(fs.readFileSync("/home/user/reader/lib/library/shelves.json", "utf8"));
const books = shelves.shelves.flatMap((s: any) => (s.books ?? []).map((b: any) => ({ ...b, shelf: s.id })));
const results: any[] = [];
for (const b of books) {
  if (!b.librivox) continue;
  const r: any = { title: b.title, id: b.librivox };
  try {
    const x = await librivoxBook(b.librivox);
    if (!x) { r.ok = false; r.err = "null"; }
    else {
      r.ok = x.chapters.length > 0; r.lvTitle = x.title; r.lvAuthor = x.author;
      r.chapters = x.chapters.length; r.seconds = x.seconds;
      r.sumDur = x.chapters.reduce((n, c) => n + c.duration, 0);
      r.nonHttps = x.chapters.filter((c) => !c.src.startsWith("https://")).length;
      r.zeroDur = x.chapters.filter((c) => !c.duration).length;
      r.noTitle = x.chapters.filter((c) => /^Chapter \d+$/.test(c.title)).length;
      r.readers = new Set(x.chapters.map((c) => c.reader)).size;
      r.noReader = x.chapters.filter((c) => !c.reader).length;
      r.descLen = x.description.length; r.cover = x.cover;
      r.firstTitles = x.chapters.slice(0, 3).map((c) => c.title);
      r.src0 = x.chapters[0]?.src;
      const a = await librivoxArticle(librivoxRef(b.librivox), b.cover);
      r.articleOk = !!a; r.articleJson = JSON.stringify(a).length;
    }
  } catch (e: any) { r.ok = false; r.err = String(e?.message ?? e); }
  results.push(r);
  console.log(r.id, r.ok, r.chapters, r.seconds, r.err ?? "");
  await new Promise((s) => setTimeout(s, 700));
}
fs.writeFileSync(`${OUT}/librivox.json`, JSON.stringify(results, null, 1));
