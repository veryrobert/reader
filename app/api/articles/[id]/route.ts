import { isAuthed, unauthorized } from "@/lib/auth";
import { deleteArticle, getArticle } from "@/lib/articles";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  if (!(await isAuthed(req))) return unauthorized();
  const { id } = await params;
  const article = await getArticle(id);
  if (!article) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(article);
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!(await isAuthed(req))) return unauthorized();
  const { id } = await params;
  await deleteArticle(id);
  return new Response(null, { status: 204 });
}
