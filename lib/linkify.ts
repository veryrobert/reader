import type { Link } from "./types";

const URL_RE = /https?:\/\/[^\s<>"'`]+/g;

/** Web addresses written out in the text (a video's description, say), as links. */
export function urlLinks(text: string): Link[] {
  const out: Link[] = [];
  for (const m of text.matchAll(URL_RE)) {
    // Leave off punctuation that ends the sentence rather than the address.
    let href = m[0].replace(/[.,;:!?]+$/, "");
    if (href.endsWith(")") && !href.includes("(")) href = href.slice(0, -1);
    out.push({ start: m.index!, end: m.index! + href.length, href });
  }
  return out;
}

/** A paragraph's own links, plus any written-out addresses they don't already cover. */
export function withUrlLinks(text: string, links: Link[] = []): Link[] {
  const extra = urlLinks(text).filter((u) => !links.some((l) => u.start < l.end && u.end > l.start));
  return extra.length ? [...links, ...extra].sort((a, b) => a.start - b.start) : links;
}
