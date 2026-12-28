import { isAuthed, unauthorized } from "@/lib/auth";
import { searchBooks } from "@/lib/library/search";

export const runtime = "nodejs";
export const maxDuration = 30;

/** GET ?q= → free books from Project Gutenberg and LibriVox, text and recording together where both exist. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const books = await searchBooks(q).catch(() => []);
  return Response.json({ books }, { headers: { "cache-control": books.length ? "private, max-age=86400" : "no-store" } });
}
