import fs from "node:fs";
import { gutenbergArticle, gutenbergWords } from "/home/user/reader/lib/library/sources.ts";
const OUT = "/tmp/claude-0/s/246891653478/scratchpad/agent-data";
const shelves = JSON.parse(fs.readFileSync("/home/user/reader/lib/library/shelves.json", "utf8"));
const books = shelves.shelves.flatMap((s: any) => (s.books ?? []).map((b: any) => ({ ...b, shelf: s.id })));
const orig = globalThis.fetch;
globalThis.fetch = (async (u: any, init?: any) => {
  const r = await orig(u, init);
  const url = String(u);
  if (url.endsWith("-images.html") && r.ok) {
    const t = await r.clone().text();
    fs.writeFileSync(`${OUT}/html/${url.match(/pg(\d+)-images/)![1]}.html`, t);
  }
  return r;
}) as any;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: any[] = fs.existsSync(`${OUT}/gutenberg.json`) ? JSON.parse(fs.readFileSync(`${OUT}/gutenberg.json`,"utf8")) : [];
const done = new Set<number>(results.map((r: any) => r.id));
for (const b of books) {
  if (!b.gutenberg || done.has(b.gutenberg)) continue;
  done.add(b.gutenberg);
  const r: any = { title: b.title, author: b.author, id: b.gutenberg, shelf: b.shelf };
  try {
    const a = await gutenbergArticle(`https://www.gutenberg.org/ebooks/${b.gutenberg}`);
    r.ok = !!a;
    if (a) {
      r.words = a.wordCount; r.blocks = a.blocks.length; r.json = JSON.stringify(a).length;
      r.first = a.blocks.slice(0, 12).map((x: any) => `${x.type}${x.level ?? ""}: ${x.text.slice(0, 90)}`);
      r.last = a.blocks.slice(-6).map((x: any) => `${x.type}: ${x.text.slice(0, 90)}`);
      r.artTitle = a.title; r.artAuthor = a.author; r.summary = (a.description ?? "").slice(0, 80);
      const all = a.blocks.map((x: any) => x.text);
      const re = (p: RegExp) => all.filter((t: string) => p.test(t)).length;
      r.licence = re(/Project Gutenberg|gutenberg\.org|PROJECT GUTENBERG/);
      r.produced = re(/^Produced by|Transcriber|transcriber/);
      r.illus = re(/^\[?Illustration|^\[Illustration/i);
      r.pagenums = re(/^\[?(p\.|Page )?\d{1,4}\]?$/i);
      r.tiny = a.blocks.slice(0, 200).filter((x: any) => x.type === "p" && x.text.split(/\s+/).length <= 4).length;
      r.headings = a.blocks.filter((x: any) => x.type === "h").length;
      r.longHeads = a.blocks.filter((x: any) => x.type === "h" && x.text.length > 120).length;
    }
  } catch (e: any) { r.ok = false; r.err = String(e?.message ?? e); }
  await sleep(1500);
  try { r.estWords = await gutenbergWords(b.gutenberg); } catch {}
  results.push(r);
  console.log(r.id, r.ok, r.words, r.blocks, r.json, r.err ?? "");
  fs.writeFileSync(`${OUT}/gutenberg.json`, JSON.stringify(results, null, 1));
  await sleep(2000);
}
