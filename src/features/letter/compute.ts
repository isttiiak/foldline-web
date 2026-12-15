import type { EditionFormat, ReadState } from "@/features/books/schemas";

export type LetterReadInput = {
  state: ReadState;
  finishedOn: string | null;
  rating: number | null;
  reflection: string | null;
  format: EditionFormat | null;
  language: string | null;
  pageCount: number | null;
  durationMinutes: number | null;
};

export type LetterBookInput = {
  workId: string;
  title: string;
  authors: string[];
  reads: LetterReadInput[];
};

export type LetterHighlightInput = {
  id: string;
  workId: string;
  bookTitle: string;
  authors: string[];
  text: string | null;
  note: string | null;
  location: string | null;
  favourite: boolean;
  createdAt: string;
};

export type LetterFinishedBook = {
  workId: string;
  title: string;
  authors: string[];
  finishedOn: string;
  rating: number | null;
  reflection: string | null;
  format: EditionFormat | null;
  language: string | null;
  pageCount: number | null;
  durationMinutes: number | null;
};

export type YearLetter = {
  year: number;
  availableYears: number[];
  booksFinished: number;
  books: LetterFinishedBook[];
  pagesRead: { total: number; books: number };
  listening: { minutes: number; books: number };
  formats: { key: EditionFormat; count: number }[];
  languages: { key: string | null; count: number }[];
  reflections: {
    workId: string;
    title: string;
    authors: string[];
    finishedOn: string;
    reflection: string;
  }[];
  highlights: LetterHighlightInput[];
};

function tally<K>(keys: K[]): { key: K; count: number }[] {
  const counts = new Map<K, number>();
  for (const key of keys) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .map(([key, count]) => ({ key, count }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        Number(a.key === null) - Number(b.key === null) ||
        String(a.key).localeCompare(String(b.key)),
    );
}

/**
 * Pure summary of a single reading year: books finished, pages, listening
 * time, formats, languages, reflections, and highlights from that year.
 */
export function computeYearLetter(
  input: {
    books: LetterBookInput[];
    highlights: LetterHighlightInput[];
    currentYear: number;
  },
  year: number,
): YearLetter {
  const yearPrefix = `${year}-`;
  const yearSet = new Set<number>([input.currentYear, year]);

  const finishedBooks: LetterFinishedBook[] = [];
  for (const book of input.books) {
    for (const read of book.reads) {
      if (read.state !== "finished" || !read.finishedOn) continue;
      const readYear = Number(read.finishedOn.slice(0, 4));
      if (Number.isInteger(readYear) && readYear >= 1900) {
        yearSet.add(readYear);
      }
      if (!read.finishedOn.startsWith(yearPrefix)) continue;
      finishedBooks.push({
        workId: book.workId,
        title: book.title,
        authors: book.authors,
        finishedOn: read.finishedOn,
        rating: read.rating,
        reflection: read.reflection?.trim() ? read.reflection.trim() : null,
        format: read.format,
        language: read.language,
        pageCount: read.pageCount,
        durationMinutes: read.durationMinutes,
      });
    }
  }

  finishedBooks.sort(
    (a, b) =>
      a.finishedOn.localeCompare(b.finishedOn) ||
      a.title.localeCompare(b.title),
  );

  for (const highlight of input.highlights) {
    const hYear = Number(highlight.createdAt.slice(0, 4));
    if (Number.isInteger(hYear) && hYear >= 1900) {
      yearSet.add(hYear);
    }
  }

  const yearHighlights = input.highlights
    .filter((h) => h.createdAt.startsWith(yearPrefix))
    .sort(
      (a, b) =>
        Number(b.favourite) - Number(a.favourite) ||
        b.createdAt.localeCompare(a.createdAt),
    );

  let pagesTotal = 0;
  let pagesBooks = 0;
  let minutesTotal = 0;
  let minutesBooks = 0;

  for (const book of finishedBooks) {
    if (book.pageCount && book.pageCount > 0) {
      pagesTotal += book.pageCount;
      pagesBooks += 1;
    }
    if (book.durationMinutes && book.durationMinutes > 0) {
      minutesTotal += book.durationMinutes;
      minutesBooks += 1;
    }
  }

  const formats = tally(
    finishedBooks
      .map((b) => b.format)
      .filter((f): f is EditionFormat => f !== null),
  );
  const languages = tally(finishedBooks.map((b) => b.language));

  const reflections = finishedBooks.flatMap((book) =>
    book.reflection
      ? [
          {
            workId: book.workId,
            title: book.title,
            authors: book.authors,
            finishedOn: book.finishedOn,
            reflection: book.reflection,
          },
        ]
      : [],
  );

  return {
    year,
    availableYears: [...yearSet].sort((a, b) => b - a),
    booksFinished: finishedBooks.length,
    books: finishedBooks,
    pagesRead: { total: pagesTotal, books: pagesBooks },
    listening: { minutes: minutesTotal, books: minutesBooks },
    formats,
    languages,
    reflections,
    highlights: yearHighlights,
  };
}
