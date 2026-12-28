import { isAuthed, unauthorized } from "@/lib/auth";
import { gutenbergEntry, gutenbergWords, librivoxBook } from "@/lib/library/sources";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * GET ?g={gutenberg id}&l={librivox id} → what the book page shows: a short description, how long
 * the text is, and the recording's length and readers. Each source is cached for a day.
 */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const q = new URL(req.url).searchParams;
  const g = Number(q.get("g")) || 0;
  const l = Number(q.get("l")) || 0;
  const [entry, words, book] = await Promise.all([
    g ? gutenbergEntry(g).catch(() => null) : null,
    g ? gutenbergWords(g).catch(() => null) : null,
    l ? librivoxBook(l).catch(() => null) : null,
  ]);
  const readers = new Set((book?.chapters ?? []).map((c) => c.reader).filter(Boolean));
  return Response.json(
    {
      description: shorten(entry?.summary || book?.description || ""),
      words,
      recording: book
        ? { seconds: book.seconds, chapters: book.chapters.length, readers: readers.size, reader: readers.size === 1 ? [...readers][0] : undefined, cover: book.cover }
        : null,
    },
    { headers: { "cache-control": (g && !entry) || (l && !book) ? "no-store" : "private, max-age=86400" } },
  );
}

/** The first two or three sentences: a description, not a review. */
function shorten(text: string) {
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*/g) ?? [text];
  let out = "";
  for (const s of sentences) {
    if (out && out.length + s.length > 360) break;
    out += s;
  }
  return out.trim();
}
