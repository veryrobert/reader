import type { ArticleMeta, Highlight } from "./types";

export function highlightsMarkdown(a: Pick<ArticleMeta, "title" | "url" | "site" | "author">, list: Highlight[]) {
  const byline = [a.author, a.site].filter(Boolean).join(", ");
  const lines = [`## ${a.title}`, "", [byline, a.url].filter(Boolean).join(" · "), ""];
  for (const h of [...list].sort((x, y) => x.block - y.block || x.start - y.start)) {
    lines.push(`> ${h.text}`);
    if (h.note) lines.push("", h.note);
    lines.push("");
  }
  return lines.join("\n").trim();
}

/**
 * Adds new highlights to an article's, joining any that overlap in the same paragraph: highlighting over
 * an existing highlight recolours and extends it rather than stacking a second one on top. The joined
 * highlight keeps the oldest one's id, date and notes, and takes the new colour.
 */
export function mergeHighlights(existing: Highlight[], added: Highlight[], textOf: (block: number) => string): Highlight[] {
  let all = [...existing];
  for (const h of added) {
    const overlapping = all.filter((o) => o.block === h.block && o.start < h.end && h.start < o.end);
    if (!overlapping.length) {
      all.push(h);
      continue;
    }
    const oldest = [...overlapping].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    const start = Math.min(h.start, ...overlapping.map((o) => o.start));
    const end = Math.max(h.end, ...overlapping.map((o) => o.end));
    const notes = overlapping.map((o) => o.note?.trim()).filter(Boolean);
    const joined: Highlight = {
      ...oldest,
      start,
      end,
      text: textOf(h.block).slice(start, end).trim(),
      color: h.color,
      ...(notes.length ? { note: notes.join("\n\n") } : {}),
    };
    all = all.filter((o) => !overlapping.includes(o));
    all.push(joined);
  }
  return all;
}
