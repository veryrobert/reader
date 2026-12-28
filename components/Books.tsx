"use client";

import { useEffect, useState } from "react";
import { MagnifyingGlass, X, CircleNotch, FunnelSimple } from "@phosphor-icons/react";
import { motion } from "motion/react";
import BookCover from "./BookCover";
import BookSheet from "./BookSheet";
import Sheet from "./Sheet";
import { SHELVES, bookKey, type ShelfBook } from "@/lib/library";

// The Library: a wall of free classics, shelf by shelf. Covers do the work; the title and author sit
// small underneath. Continue and My books show once there's something in them.

export default function Books({
  yours = {},
  onSave,
  onOpen,
}: {
  yours?: Record<string, ShelfBook[]>;
  onOpen: (id: string) => void;
  onSave: (url: string, opts?: { openAfter?: boolean; extra?: Record<string, string>; speak?: boolean }) => Promise<boolean>;
}) {
  const [open, setOpen] = useState<ShelfBook | null>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<BookFilters>({});
  const [filtering, setFiltering] = useState(false);
  const filtered = Object.values(filters).some(Boolean);
  const found = useSearch(query, filters);
  const pick = (b: ShelfBook) => (b.article ? onOpen(b.article) : setOpen(b));
  const shelves = SHELVES.map((s) => ({ ...s, books: s.yours ? (yours[s.id] ?? []) : (s.books ?? []) })).filter((s) => s.books.length);
  const q = query.trim().toLowerCase();
  // Your own books for the same words a search needs: three letters, not just "the" or "of".
  const meaningful = q.length >= 3 && q.split(/\s+/).some((w) => w.length > 2 && !["the", "and", "for"].includes(w));
  const mine = meaningful && !filtered ? (yours.mine ?? []).filter((b) => `${b.title} ${b.author}`.toLowerCase().includes(q)) : [];
  // Search results leave out what's already in My books.
  const sameBook = (a: ShelfBook, b: ShelfBook) =>
    (a.gutenberg && a.gutenberg === b.gutenberg) ||
    (a.title.toLowerCase().replace(/^(the|a|an) /, "") === b.title.toLowerCase().replace(/^(the|a|an) /, "") && a.author.toLowerCase() === b.author.toLowerCase());
  const others = found.books.filter((b) => !mine.some((m) => sameBook(m, b)));
  return (
    <div className="mt-2">
      <div className="sticky top-[env(safe-area-inset-top)] z-10 -mx-5 bg-bg/90 px-5 pb-3 sm:-mx-8 sm:px-8 pt-2 backdrop-blur">
        <label className="flex h-11 items-center gap-2.5 rounded-full bg-sunk px-4 ring-1 ring-line focus-within:ring-ink-3">
          <MagnifyingGlass size={17} className="shrink-0 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Title or author"
            aria-label="Search books"
            enterKeyHint="search"
            autoCorrect="off"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
          />
          {found.busy ? <CircleNotch size={16} className="shrink-0 animate-spin text-ink-3" /> : null}
          {query ? (
            <button onClick={() => setQuery("")} aria-label="Clear" className="-mr-1 grid size-8 shrink-0 place-items-center text-ink-3">
              <X size={16} />
            </button>
          ) : null}
          <button
            onClick={() => setFiltering(true)}
            aria-label={filtered ? "Filters (on)" : "Filters"}
            title="Filters"
            className="hit relative -mr-1.5 grid size-8 shrink-0 place-items-center text-ink-2"
          >
            <FunnelSimple size={18} weight={filtered ? "fill" : "regular"} />
            {filtered ? <span className="absolute right-0.5 top-1 size-[7px] rounded-full bg-ink ring-2 ring-sunk" /> : null}
          </button>
        </label>
      </div>
      {q || filtered ? (
        <>
          {mine.length ? <Grid name="My books" books={mine} onPick={pick} /> : null}
          {others.length ? (
            <Grid name={mine.length ? "Free books" : undefined} books={others} onPick={pick} />
          ) : !found.busy && found.done ? (
            mine.length ? null : <p className="mt-4 text-[15px] leading-relaxed text-ink-3">{filtered ? "No books match those filters." : "No books found."}</p>
          ) : null}
        </>
      ) : null}
      {!q && !filtered && shelves.map((s, si) => (
        <section key={s.id} className="mt-8 first:mt-2">
          <h2 className="title-serif text-[23px] leading-tight">{s.name}</h2>
          <ul
            className="no-scrollbar -mx-5 mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden overscroll-x-contain px-5 pb-1 [&_img]:[-webkit-user-drag:none] sm:-mx-8 sm:px-8"
            style={{ scrollPaddingInline: 20 }}
          >
            {s.books.map((b, i) => (
              <motion.li
                className="w-[calc((100vw-52px)/2.5)] shrink-0 snap-start min-[375px]:w-[calc((100vw-92px)/3)] sm:w-[150px]" /* phones: three books and the edge of a fourth, two and a half on small ones, so the row reads as one to scroll */
                key={bookKey(b)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, transition: { delay: si < 2 ? Math.min(i, 8) * 0.025 : 0 } }}
              >
                <button onClick={() => (b.article ? onOpen(b.article) : setOpen(b))} className="block w-full text-left transition-transform duration-200 active:scale-[0.98]">
                  <BookCover title={b.title} author={b.author} image={b.cover} eager={si === 0 && i < 4} />
                  <p className="mt-2.5 line-clamp-2 text-[13px] leading-snug text-ink">{b.title}</p>
                  <p className="mt-0.5 truncate text-[12px] text-ink-3">{b.author}</p>
                </button>
              </motion.li>
            ))}
          </ul>
        </section>
      ))}
      <BookSheet book={open} onClose={() => setOpen(null)} onSave={onSave} />
      <Sheet open={filtering} onClose={() => setFiltering(false)} title="Filters">
        <FilterPicker value={filters} onChange={setFilters} />
      </Sheet>
    </div>
  );
}

function Grid({ name, books, onPick }: { name?: string; books: ShelfBook[]; onPick: (b: ShelfBook) => void }) {
  return (
    <section className="mt-6 first:mt-2">
      {name ? <h2 className="title-serif text-[23px] leading-tight">{name}</h2> : null}
      <ul className={`${name ? "mt-4" : "mt-2"} grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6`}>
        {books.map((b) => (
          <li key={bookKey(b)}>
            <button onClick={() => onPick(b)} className="block w-full text-left transition-transform duration-200 active:scale-[0.98]">
              <BookCover title={b.title} author={b.author} image={b.cover} />
              <p className="mt-2.5 line-clamp-2 text-[13px] leading-snug text-ink">{b.title}</p>
              <p className="mt-0.5 truncate text-[12px] text-ink-3">{b.author}</p>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type BookFilters = { kind?: string; era?: string; length?: string; audio?: boolean };

const GROUPS: { key: keyof BookFilters; name: string; options: [string, string][] }[] = [
  { key: "audio", name: "Audio", options: [["1", "Has a recording"]] },
  { key: "length", name: "Length", options: [["short", "Under 4 h"], ["medium", "4–12 h"], ["long", "Longer"]] },
  { key: "kind", name: "Kind", options: [["novels", "Novels"], ["plays", "Plays"], ["poetry", "Poetry"], ["stories", "Short stories"], ["nonfiction", "Non-fiction"]] },
  { key: "era", name: "Era", options: [["before1800", "Before 1800"], ["1800s", "1800s"], ["1900s", "1900s"]] },
];

/** One choice in each group: tap to choose, tap again to clear. */
function FilterPicker({ value, onChange }: { value: BookFilters; onChange: (f: BookFilters) => void }) {
  const any = Object.values(value).some(Boolean);
  return (
    <div className="pb-4">
      {GROUPS.map((g) => (
        <div key={g.key} className="mt-5 first:mt-1">
          <p className="text-[13px] text-ink-3">{g.name}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {g.options.map(([v, label]) => {
              const on = g.key === "audio" ? Boolean(value.audio) : value[g.key] === v;
              return (
                <button
                  key={v}
                  aria-pressed={on}
                  onClick={() => onChange({ ...value, [g.key]: on ? undefined : g.key === "audio" ? true : v })}
                  className={`h-9 rounded-full px-3.5 text-[14px] transition-colors duration-150 ${on ? "bg-ink text-bg" : "text-ink ring-1 ring-line"}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <button
        onClick={() => onChange({})}
        disabled={!any}
        className="mt-7 h-10 w-full rounded-full text-[14px] text-ink-2 ring-1 ring-line disabled:opacity-40"
      >
        Clear filters
      </button>
    </div>
  );
}

const searches = new Map<string, Promise<ShelfBook[]>>();

/** The free catalogues' books for a query and filters, a moment after typing stops. */
function useSearch(query: string, filters: BookFilters = {}) {
  const [state, setState] = useState<{ q: string; books: ShelfBook[]; busy: boolean; done: boolean }>({ q: "", books: [], busy: false, done: false });
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v === true ? "1" : String(v));
  const fp = params.toString();
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 && !fp) {
      setState({ q, books: [], busy: false, done: false });
      return;
    }
    let live = true;
    setState({ q, books: [], busy: true, done: false }); // not the last search's books under this one
    const t = setTimeout(() => {
      const key = `${q.length >= 3 ? q.toLowerCase() : ""}|${fp}`;
      const url = `/api/library/search?q=${encodeURIComponent(q.length >= 3 ? q : "")}${fp ? `&${fp}` : ""}`;
      if (!searches.has(key))
        searches.set(
          key,
          fetch(url)
            .then((r) => (r.ok ? r.json() : { books: [] }))
            .then((d: { books?: ShelfBook[] }) => d.books ?? [])
            .catch(() => [])
            .then((books) => {
              if (!books.length) searches.delete(key);
              return books;
            }),
        );
      searches.get(key)!.then((books) => live && setState({ q, books, busy: false, done: true }));
    }, q.length >= 3 ? 550 : 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, fp]);
  return state;
}
