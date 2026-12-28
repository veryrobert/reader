import "server-only";
import { Defuddle } from "defuddle/node";
import { parseHTML } from "linkedom";
import type { Article, Block, Link } from "./types";
import { sameImage } from "./urls";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

// Google TTS limits: 5,000 bytes for Chirp, 4,000 for Gemini. Keep blocks well under.
const MAX_BYTES = 2800;

const HEADERS = {
  "user-agent": UA,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-GB,en;q=0.9",
};

/** The page isn't there: no point asking another way. */
class Gone extends Error {}

async function direct(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS, redirect: "follow", signal: AbortSignal.timeout(15_000) });
  if (res.status === 404 || res.status === 410) throw new Gone("That page wasn’t found.");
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
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`The page couldn't be loaded (${res.status})`);
  return res.text();
}

export async function fetchPage(url: string, preferReader = false): Promise<string> {
  if (preferReader) return viaReader(url);
  try {
    return await direct(url);
  } catch (err) {
    if (err instanceof Gone) throw err;
    try {
      return await viaReader(url);
    } catch (again) {
      if ((again as Error).name === "TimeoutError" || (err as Error).name === "TimeoutError") throw new Error("The site took too long to answer.");
      throw again;
    }
  }
}

// The text of the pages sites show a script instead of the article.
const BOT_CHECK = /enable (JS|JavaScript)|disable any ad ?blocker|security verification|verify (that )?you are (a )?human|captcha|access denied|just a moment\.\.\./i;
// Phrases only a bot check uses (Cloudflare and similar), however long the page around them.
const BOT_PAGE = /performing security verification|verifies you are not a bot|incompatible browser extension or network configuration|checking (if the site connection is secure|your browser before accessing)|attention required!? \| cloudflare|enable javascript and cookies to continue|press (&|and) hold|are you a robot|sorry, you have been blocked|cloudflare ray id|you are unable to access/i;

/** The page is a bot check rather than the article. */
function isBotCheck(title: string, blocks: Block[]) {
  const text = blocks.filter((b) => b.type !== "img").map((b) => b.text).join(" ");
  const opening = `${title} ${text.split(/\s+/).slice(0, 120).join(" ")}`;
  if (/^attention required/i.test(title)) return true;
  return BOT_PAGE.test(opening) || (text.split(/\s+/).length < 80 && BOT_CHECK.test(`${title} ${text}`));
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const bytes = (s: string) => Buffer.byteLength(s, "utf8");

export function splitLong(text: string): string[] {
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
  // Footnote marks ("aliqua.¹") and the back-arrows in the notes: noise in the text and when read aloud.
  for (const a of document.querySelectorAll('sup a[href^="#"], a.footnote-ref, a[rel="footnote"], a.footnote-backref, a[rev="footnote"]'))
    (a.closest("sup") ?? a).remove();
  for (const a of document.querySelectorAll('a[href^="#"]')) if (/^[↩↑⤴︎\s]+$/.test(a.textContent ?? "")) a.remove();
  const blocks: Block[] = [];
  const seenImages = new Set<string>();

  const pushText = (type: Block["type"], source: string | Element, level?: number, extra?: Partial<Block>) => {
    const raw = typeof source === "string" ? source : (source.textContent ?? "");
    // Code keeps its lines and indents; everything else is one run of text.
    const text = type === "pre" ? raw.replace(/^\s*\n|\s+$/g, "") : clean(raw);
    if (!text) return;
    const links = typeof source === "string" ? [] : linksIn(source, text, baseUrl);
    let from = 0;
    for (const part of type === "pre" ? [text] : splitLong(text)) {
      const at = text.indexOf(part, from);
      from = at + part.length;
      const own = links
        .filter((l) => l.start >= at && l.end <= at + part.length)
        .map((l) => ({ ...l, start: l.start - at, end: l.end - at }));
      const block: Block = { ...(level ? { type, text: part, level } : { type, text: part }), ...extra };
      if (own.length) block.links = own;
      blocks.push(block);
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

  // Lists: numbered ones keep their numbers, and a list inside an item follows it, stepped in.
  const list = (el: Element, depth: number) => {
    const ordered = el.tagName.toLowerCase() === "ol";
    let n = Number(el.getAttribute("start")) || 1;
    for (const li of Array.from(el.children)) {
      if (li.tagName.toLowerCase() !== "li") continue;
      const nested = Array.from(li.children).filter((c) => /^(ul|ol)$/i.test(c.tagName));
      nested.forEach((c) => c.remove());
      pushText("li", li, undefined, { ...(ordered ? { n: n++ } : {}), ...(depth ? { depth } : {}) });
      nested.forEach((c) => list(c, Math.min(depth + 1, 3)));
    }
  };
  // Tables: kept as a table to look at; the voice skips them.
  const table = (el: Element) => {
    const rows = Array.from(el.querySelectorAll("tr"))
      .map((tr) => Array.from(tr.children).filter((c) => /^t[hd]$/i.test(c.tagName)).map((c) => clean(c.textContent ?? "")))
      .filter((r) => r.some(Boolean))
      .slice(0, 80);
    if (rows.length) blocks.push({ type: "table", text: "", rows });
  };

  const walk = (node: Element) => {
    for (const el of Array.from(node.children)) {
      const tag = el.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) pushText("h", el, Number(tag[1]));
      else if (tag === "p") {
        el.querySelectorAll("img").forEach(pushImage);
        pushText("p", el);
      } else if (tag === "blockquote") {
        const inner = el.querySelectorAll("p");
        if (inner.length) inner.forEach((p) => pushText("quote", p as unknown as Element));
        else pushText("quote", el);
      } else if (tag === "ul" || tag === "ol") list(el, 0);
      else if (tag === "table") table(el);
      else if (tag === "pre") pushText("pre", el.textContent ?? "");
      else if (tag === "img") pushImage(el);
      else if (tag === "figure" || tag === "picture") {
        el.querySelectorAll("img").forEach(pushImage);
        const cap = el.querySelector("figcaption");
        if (cap) pushText("p", cap as unknown as Element, undefined, { caption: true });
      } else if (["script", "style", "nav", "footer", "aside", "form", "button"].includes(tag)) {
        continue;
      } else if (el.children.length) walk(el);
      else pushText("p", el);
    }
  };

  walk(document.body as unknown as Element);
  return blocks;
}

/** Where each link sits in the element's cleaned text. */
export function linksIn(el: Element, text: string, base: string): Link[] {
  const out: Link[] = [];
  let from = 0;
  el.querySelectorAll("a[href]").forEach((a) => {
    const label = clean(a.textContent ?? "");
    const raw = a.getAttribute("href") ?? "";
    if (!label || raw.startsWith("#") || raw.startsWith("javascript:")) return;
    const href = absolute(raw, base);
    if (!href || !/^https?:|^mailto:/.test(href)) return;
    const at = text.indexOf(label, from);
    if (at < 0) return;
    out.push({ start: at, end: at + label.length, href });
    from = at + label.length;
  });
  return out;
}

/** Links for an article saved before links were kept: the page is read again, and links are only
 *  taken where the paragraph's text is unchanged, so positions and highlights still line up. */
export async function linksFor(article: Article): Promise<Record<number, Link[]>> {
  const fresh = await extract(article.url);
  const out: Record<number, Link[]> = {};
  const byText = new Map<string, Link[]>();
  fresh.blocks.forEach((b) => b.links?.length && !byText.has(b.text) && byText.set(b.text, b.links));
  article.blocks.forEach((b, i) => {
    const links = byText.get(b.text);
    if (links) out[i] = links;
  });
  return out;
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
  if (!providedHtml && (blocks.filter((b) => b.type !== "img").length < 2 || isBotCheck(result.title ?? "", blocks))) {
    try {
      html = await fetchPage(url, true);
      const retry = await Defuddle(html, url);
      const retryBlocks = toBlocks(retry.content ?? "", url);
      if (isBotCheck(result.title ?? "", blocks) ? !isBotCheck(retry.title ?? "", retryBlocks) : retryBlocks.length > blocks.length) {
        result = retry;
        blocks = retryBlocks;
      }
    } catch {}
  }

  // A bot check rather than the article: say so, instead of saving "Please enable JS".
  if (isBotCheck(result.title ?? "", blocks)) {
    throw new Error("This site blocks apps like this one. Save it from Safari's share sheet instead, which sends the page as you see it.");
  }

  // Drop a leading heading that repeats the title.
  const title = clean(result.title || "") || new URL(url).hostname;
  if (blocks[0]?.type === "h" && blocks[0].text.toLowerCase() === title.toLowerCase()) {
    blocks.shift();
  }
  // And the header picture shown again near the top (often at another size), with its caption.
  const image = absolute(result.image, url);
  for (let i = 0; i < Math.min(4, blocks.length); i++) {
    if (blocks[i].type !== "img" || !sameImage(blocks[i].src, image)) continue;
    blocks.splice(i, 1);
    const next = blocks[i];
    if (next?.type === "p" && next.text.length < 400 && /\b(Photograph|Photo|Picture|Image|Credit)s?:/i.test(next.text)) blocks.splice(i, 1);
    break;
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
    image,
    favicon: absolute(result.favicon, url),
    description: clean(result.description || "") || undefined,
    wordCount,
    minutes: Math.max(1, Math.round(wordCount / 230)),
    savedAt: new Date().toISOString(),
    blocks,
  };
}
