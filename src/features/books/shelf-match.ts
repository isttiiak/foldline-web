import { bookKey } from "@/features/merge/duplicates";
import { toIsbn13 } from "@/features/metadata/isbn";
import type { BookCandidate } from "@/features/metadata/types";

export type ShelfKeys = {
  isbns: string[];
  keys: string[];
};

export type ShelfKeySets = {
  isbns: ReadonlySet<string>;
  keys: ReadonlySet<string>;
};

/** Which of the reader's books an ISBN, a title and author or a catalogue id is. */
export type ShelfEntries = {
  isbns: [isbn13: string, bookId: string][];
  keys: [key: string, bookId: string][];
  works: [openLibraryWork: string, bookId: string][];
};

export function shelfKeysOf(entries: ShelfEntries): ShelfKeys {
  return {
    isbns: entries.isbns.map(([isbn]) => isbn),
    keys: entries.keys.map(([key]) => key),
  };
}

/** The reader's book that a catalogue record describes, or null. */
export function shelfFinder(entries: ShelfEntries) {
  const isbns = new Map(entries.isbns);
  const keys = new Map(entries.keys);
  const works = new Map(entries.works);
  return (candidate: MatchFields & Pick<BookCandidate, "providerIds">) => {
    const { isbn, titles } = matchKeys(candidate);
    const work = candidate.providerIds.openlibrary?.work;
    return (
      (work && works.get(work)) ??
      (isbn && isbns.get(isbn)) ??
      titles.map((key) => keys.get(key)).find(Boolean) ??
      null
    );
  };
}

/** Convert serialized shelf keys into fast lookup sets for search result matching. */
export function toShelfKeySets(shelfKeys: ShelfKeys): ShelfKeySets {
  return {
    isbns: new Set(shelfKeys.isbns),
    keys: new Set(shelfKeys.keys),
  };
}

type MatchFields = Pick<
  BookCandidate,
  "title" | "authors" | "isbn13" | "isbn10" | "asListed"
>;

/** What a candidate is recognised by: its ISBN-13 and its title with first author. */
function matchKeys(candidate: MatchFields) {
  const isbn =
    candidate.isbn13 ?? (candidate.isbn10 ? toIsbn13(candidate.isbn10) : null);
  // Also as the catalogue spells it: it may have been added that way before.
  const titles = [candidate, candidate.asListed].flatMap((book) => {
    const key = book && bookKey(book.title, book.authors[0]);
    return key ? [key] : [];
  });
  return { isbn, titles };
}

/** Whether a candidate book already exists on the shelf (by ISBN-13 or titleKey + firstAuthor). */
export function isCandidateOnShelf(
  candidate: MatchFields,
  shelf: ShelfKeySets,
): boolean {
  const { isbn, titles } = matchKeys(candidate);
  return (
    (isbn !== null && shelf.isbns.has(isbn)) ||
    titles.some((key) => shelf.keys.has(key))
  );
}
