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
