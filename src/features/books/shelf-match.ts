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

/** Convert serialized shelf keys into fast lookup sets for search result matching. */
export function toShelfKeySets(shelfKeys: ShelfKeys): ShelfKeySets {
  return {
    isbns: new Set(shelfKeys.isbns),
    keys: new Set(shelfKeys.keys),
  };
}

/** Whether a candidate book already exists on the shelf (by ISBN-13 or titleKey + firstAuthor). */
export function isCandidateOnShelf(
  candidate: Pick<
    BookCandidate,
    "title" | "authors" | "isbn13" | "isbn10" | "asListed"
  >,
  shelf: ShelfKeySets,
): boolean {
  const isbn13 =
    candidate.isbn13 ?? (candidate.isbn10 ? toIsbn13(candidate.isbn10) : null);
  if (isbn13 && shelf.isbns.has(isbn13)) return true;
  // Also as the catalogue spells it: it may have been added that way before.
  return [candidate, candidate.asListed].some((book) => {
    const key = book && bookKey(book.title, book.authors[0]);
    return Boolean(key && shelf.keys.has(key));
  });
}
