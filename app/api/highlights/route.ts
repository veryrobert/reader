import { isAuthed, unauthorized } from "@/lib/auth";
import { listArticles } from "@/lib/articles";
import { readState } from "@/lib/state";
import { highlightsMarkdown } from "@/lib/highlights";

export const runtime = "nodejs";

/** All highlights as a Markdown file. ?id= for one article. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const only = new URL(req.url).searchParams.get("id");
  const [articles, state] = await Promise.all([listArticles(), readState()]);
  const md = articles
    .filter((a) => (!only || a.id === only) && state.articles[a.id]?.highlights?.length)
    .map((a) => highlightsMarkdown(a, state.articles[a.id].highlights ?? []))
    .join("\n\n---\n\n");
  if (!md) return Response.json({ error: "No highlights yet." }, { status: 404 });
  return new Response(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${only ? "highlights" : "reader-highlights"}.md"`,
    },
  });
}
