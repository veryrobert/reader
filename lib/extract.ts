import "server-only";
import { Defuddle } from "defuddle/node";
import { parseHTML } from "linkedom";
import type { Article, Block } from "./types";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

// Google TTS limits: 5,000 bytes for Chirp, 4,000 for Gemini. Keep blocks well under.
const MAX_BYTES = 2800;

const HEADERS = {
  "user-agent": UA,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-GB,en;q=0.9",
};

async function direct(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS, redirect: "follow" });
  if (!res.ok) throw new Error(`The page returned ${res.status}`);
  return res.text();
}

/**
 * Some sites turn away requests from servers. Jina Reader (r.jina.ai) loads the page
 * in a real browser and hands back its HTML, which Defuddle then cleans as usual.
 */
async function viaReader(url: string): Promise<string> {
  const res = await fetch(`https://r.jina.ai/${url}`, {
    headers: { "x-return-format": "html", accept: "text/html" },
  });
  if (!res.ok) throw new Error(`The page couldn't be loaded (${res.status})`);
  return res.text();
}

export async function fetchPage(url: string, preferReader = false): Promise<string> {
  if (preferReader) return viaReader(url);
  try {
    return await direct(url);
  } catch {
    return viaReader(url);
  }
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const bytes = (s: string) => Buffer.byteLength(s, "utf8");

function splitLong(text: string): string[] {
  if (bytes(text) <= MAX_BYTES) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  let current = "";
  for (const s of sentences) {
    if (current && bytes(current + s) > MAX_BYTES) {
      out.push(current.trim());
      current = "";
    }
    current += s;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

function toBlocks(html: string, baseUrl: string): Block[] {
  const { document } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  const blocks: Block[] = [];
  const seenImages = new Set<string>();

  const pushText = (type: Block["type"], raw: string, level?: number) => {
    const text = clean(raw);
    if (!text) return;
    for (const part of type === "pre" ? [text] : splitLong(text)) {
      blocks.push(level ? { type, text: part, level } : { type, text: part });
    }
  };

  const pushImage = (el: Element) => {
    const raw = el.getAttribute("src") || el.getAttribute("data-src");
    if (!raw || raw.startsWith("data:")) return;
    let src: string;
    try {
      src = new URL(raw, baseUrl).toString();
    } catch {
      return;
    }
    if (seenImages.has(src)) return;
    seenImages.add(src);
    blocks.push({ type: "img", text: "", src, alt: el.getAttribute("alt") ?? "" });
  };

  const walk = (node: Element) => {
    for (const el of Array.from(node.children)) {
      const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) pushText("h", el.textContent ?? "", Number(tag[1]));
      else if (tag === "p") {
        el.querySelectorAll("img").forEach(pushImage);
        pushText("p", el.textContent ?? "");
      } else if (tag === "blockquote") {
        const inner = el.querySelectorAll("p");
        if (inner.length) inner.forEach((p) => pushText("quote", p.textContent ?? ""));
        else pushText("quote", el.textContent ?? "");
      } else if (tag === "ul" || tag === "ol") {
        el.querySelectorAll(":scope > li").forEach((li) => pushText("li", li.textContent ?? ""));
      } else if (tag === "pre") pushText("pre", el.textContent ?? "");
      else if (tag === "img") pushImage(el);
      else if (tag === "figure" || tag === "picture") {
        el.querySelectorAll("img").forEach(pushImage);
        const cap = el.querySelector("figcaption");
        if (cap) pushText("p", cap.textContent ?? "");
      } else if (["script", "style", "nav", "footer", "aside", "form", "button"].includes(tag)) {
        continue;
      } else if (el.children.length) walk(el);
      else pushText("p", el.textContent ?? "");
    }
  };

  walk(document.body as unknown as Element);
  return blocks;
}

function absolute(value: string | undefined, base: string) {
  if (!value) return undefined;
  try {
    return new URL(value, base).toString();
  } catch {
    return undefined;
  }
}

export function newId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export async function extract(url: string, providedHtml?: string): Promise<Article> {
  let html = providedHtml || (await fetchPage(url));
  let result = await Defuddle(html, url);
  let blocks = toBlocks(result.content ?? "", url);

  // A page that loaded but had nothing readable (a bot check, a script-only page): try the reader.
  if (!providedHtml && blocks.filter((b) => b.type !== "img").length < 2) {
    try {
      html = await fetchPage(url, true);
      const retry = await Defuddle(html, url);
      const retryBlocks = toBlocks(retry.content ?? "", url);
      if (retryBlocks.length > blocks.length) {
        result = retry;
        blocks = retryBlocks;
      }
    } catch {}
  }

  // Drop a leading heading that repeats the title.
  const title = clean(result.title || "") || new URL(url).hostname;
  if (blocks[0]?.type === "h" && blocks[0].text.toLowerCase() === title.toLowerCase()) {
    blocks.shift();
  }

  const spoken = blocks.filter((b) => b.type !== "img").map((b) => b.text).join(" ");
  const wordCount = spoken ? spoken.split(/\s+/).length : 0;
  const domain = new URL(url).hostname.replace(/^www\./, "");

  return {
    id: newId(),
    url,
    title,
    site: clean(result.site || "") || domain,
    domain,
    author: clean(result.author || "") || undefined,
    published: result.published || undefined,
    image: absolute(result.image, url),
    favicon: absolute(result.favicon, url),
    description: clean(result.description || "") || undefined,
    wordCount,
    minutes: Math.max(1, Math.round(wordCount / 230)),
    savedAt: new Date().toISOString(),
    blocks,
  };
}
