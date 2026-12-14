import type { EditionFormat, ReadState } from "@/features/books/schemas";
import type { ProgressUnit } from "@/features/progress/fraction";
import { searchRank } from "@/features/search/match";
import { foldText } from "@/features/search/phonetic";

/** A book as the palette needs it: enough to find it and to log progress on it. */
export type PaletteBook = {
  id: string;
  title: string;
  titleRomanized?: string | null;
  originalTitle?: string | null;
  subtitle?: string | null;
  seriesName?: string | null;
  authors: string[];
  isbns?: string[];
  tags?: string[];
  /** The current read; null when the book has none. */
  readId: string | null;
  state: ReadState | null;
  format: EditionFormat | null;
  pageCount: number | null;
  durationMinutes: number | null;
  last: { unit: ProgressUnit; value: number; fraction: number | null } | null;
};

/** Lowercase and strip accents so "Café" is found by "cafe". Bangla passes through. */
export const fold = foldText;

/** Books matching the query across titles, Bengali phonetic variants, authors, ISBNs, and tags. */
export function matchBooks(books: PaletteBook[], query: string): PaletteBook[] {
  if (!query.trim()) return books;
  const scored: { book: PaletteBook; score: number }[] = [];
  for (const book of books) {
    const score = searchRank(book, query);
    if (score !== null) scored.push({ book, score });
  }
  return scored.sort((a, b) => a.score - b.score).map(({ book }) => book);
}

/** Books you can log progress on: they have a read that is not finished or dropped. */
export function canLogProgress(book: PaletteBook): book is PaletteBook & {
  readId: string;
} {
  return (
    book.readId !== null &&
    (book.state === "reading" ||
      book.state === "resting" ||
      book.state === "planned")
  );
}
