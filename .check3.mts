import fs from "node:fs";
import { parseHTML } from "linkedom";
const DIR = "/tmp/claude-0/s/246891653478/scratchpad/agent-data/html";
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
for (const f of fs.readdirSync(DIR)) {
  const { document } = parseHTML(fs.readFileSync(`${DIR}/${f}`, "utf8"));
  for (const el of document.querySelectorAll("#pg-header, #pg-footer, .pagenum, .toc, table, script, style")) el.remove();
  for (const el of document.querySelectorAll("h1, h2, h3, h4, p, blockquote")) {
    if (el.closest("blockquote") && el.tagName !== "BLOCKQUOTE") continue;
    const t = clean(el.textContent ?? "");
    if (/Project Gutenberg|gutenberg\.org|^Produced by|Transcriber|^\[?Illustration|^\[?(p\.|Page )?\d{1,4}\]?$/i.test(t)) {
      const anc: string[] = []; let p: any = el;
      while (p && p.tagName !== "BODY") { anc.push(p.tagName.toLowerCase() + (p.className ? "." + String(p.className).split(" ").join(".") : "") + (p.id ? "#" + p.id : "")); p = p.parentElement; }
      console.log(f, "|", anc.slice(0, 4).join("<"), "|", t.slice(0, 90));
    }
  }
}
