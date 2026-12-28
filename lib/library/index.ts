// The Library's shelves: classics found in Project Gutenberg (text) and LibriVox (recordings).
// The shelves live in shelves.json, which can be edited by hand; every book in it was checked against
// both catalogues when it was added. Continue and My books are filled from what you've saved.

import data from "./shelves.json";

export type ShelfBook = {
  title: string;
  author: string;
  gutenberg?: number; // Project Gutenberg ebook id: the text
  librivox?: number; // LibriVox audiobook id: a recording
  article?: string; // a book you've saved: opens it rather than its page
  cover?: string; // a real cover: Gutenberg's where it's a proper one, else the LibriVox recording's
};

export type Shelf = { id: string; name: string; yours?: boolean; books?: ShelfBook[] };

export const SHELVES: Shelf[] = data.shelves;

/** One key per book, whichever versions it has. */
export const bookKey = (b: ShelfBook) => (b.article ? `a${b.article}` : b.gutenberg ? `g${b.gutenberg}` : `l${b.librivox}`);
