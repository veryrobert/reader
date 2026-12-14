import { isAuthed, unauthorized } from "@/lib/auth";
import { patchArticle, readState } from "@/lib/state";
import type { ArticleState } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  return Response.json(await readState(), { headers: { "cache-control": "no-store" } });
}

/** Body: { id, patch } — patch null removes the article's state. */
export async function PATCH(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const body = (await req.json().catch(() => null)) as { id?: string; patch?: Partial<ArticleState> | null } | null;
  if (!body?.id || !/^[a-z0-9]{6,24}$/.test(body.id)) {
    return Response.json({ error: "Missing article" }, { status: 400 });
  }
  const allowed: (keyof ArticleState)[] = ["pos", "progress", "archived", "finishedAt", "highlights"];
  const patch =
    body.patch === null
      ? null
      : Object.fromEntries(Object.entries(body.patch ?? {}).filter(([k]) => allowed.includes(k as keyof ArticleState)));
  return Response.json(await patchArticle(body.id, patch));
}
