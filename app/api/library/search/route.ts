import { isAuthed, unauthorized } from "@/lib/auth";
import { browseBooks, searchBooks } from "@/lib/library/search";
import { SHELVES, type ShelfBook } from "@/lib/library";
import { SUBJECT, anyFilter, bookDetails, fits, type Era, type Filters, type Kind, type Length } from "@/lib/library/details";

export const runtime = "nodejs";
export const maxDuration = 30;

const KINDS = ["novels", "plays", "poetry", "stories", "nonfiction"];
const ERAS = ["before1800", "1800s", "1900s"];
const LENGTHS = ["short", "medium", "long"];

/**
 * GET ?q= → free books from Project Gutenberg and LibriVox, text and recording together where both exist.
 * Filters (kind, era, length, audio=1) narrow a search; with nothing typed they list books on their own:
 * the most read of that kind, or the Library's shelves.
 */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const p = new URL(req.url).searchParams;
  const q = (p.get("q") ?? "").trim();
  const pick = <T extends string>(v: string | null, ok: string[]) => (v && ok.includes(v) ? (v as T) : undefined);
  const f: Filters = {
    kind: pick<Kind>(p.get("kind"), KINDS),
    era: pick<Era>(p.get("era"), ERAS),
    length: pick<Length>(p.get("length"), LENGTHS),
    audio: p.get("audio") === "1",
  };
  let books: ShelfBook[] = [];
  if (q) books = await searchBooks(q).catch(() => []);
  else if (f.kind) books = await browseBooks(SUBJECT[f.kind]).catch(() => []);
  else if (anyFilter(f)) {
    const seen = new Set<string>();
    books = SHELVES.flatMap((s) => s.books ?? []).filter((b) => {
      const k = `${b.gutenberg ?? ""}|${b.librivox ?? ""}`;
      return !seen.has(k) && seen.add(k);
    });
  }
  if (anyFilter(f)) {
    const needDetails = Boolean(f.kind || f.era || f.length);
    const checked = await Promise.all(
      books.slice(0, 60).map(async (b) => {
        const d = needDetails && b.gutenberg ? await bookDetails(b.gutenberg) : {};
        return fits({ ...d, librivox: b.librivox }, f) ? b : null;
      }),
    );
    books = checked.filter((b): b is ShelfBook => b !== null);
  }
  return Response.json({ books }, { headers: { "cache-control": books.length ? "private, max-age=86400" : "no-store" } });
}
