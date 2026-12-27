"use client";

import { motion } from "motion/react";
import BookCover from "./BookCover";
import { SHELVES, bookKey, type ShelfBook } from "@/lib/library";

// The Library: a wall of free classics, shelf by shelf. Covers do the work; the title and author sit
// small underneath. Continue and My books show once there's something in them.

export default function Books({ yours = {} }: { yours?: Record<string, ShelfBook[]> }) {
  const shelves = SHELVES.map((s) => ({ ...s, books: s.yours ? (yours[s.id] ?? []) : (s.books ?? []) })).filter((s) => s.books.length);
  return (
    <div className="mt-2">
      {shelves.map((s, si) => (
        <section key={s.id} className="mt-8 first:mt-2">
          <h2 className="title-serif text-[22px] leading-tight">{s.name}</h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {s.books.map((b, i) => (
              <motion.li
                key={bookKey(b)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0, transition: { delay: si < 2 ? Math.min(i, 8) * 0.025 : 0 } }}
              >
                <BookCover title={b.title} author={b.author} image={b.cover} />
                <p className="mt-2.5 line-clamp-2 text-[13px] leading-snug text-ink">{b.title}</p>
                <p className="mt-0.5 truncate text-[12px] text-ink-3">{b.author}</p>
              </motion.li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
