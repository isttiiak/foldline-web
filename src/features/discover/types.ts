import type { BookCandidate } from "@/features/metadata/types";

export type DiscoverPage = {
  books: BookCandidate[];
  /** The page to ask for next, or null at the end. */
  next: number | null;
};

/** What the catalogue knows about one book, beyond its card. */
export type BookDetails = {
  /** Its Open Library work id. */
  workId: string;
  book: BookCandidate;
  subjects: string[];
  /** Open Library author ids, in the order of `book.authors`. */
  authorIds: string[];
};

export type AuthorDetails = {
  id: string;
  name: string;
  bio: string | null;
  born: string | null;
  died: string | null;
  photoUrl: string | null;
  wikipediaUrl: string | null;
};
