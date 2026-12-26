import { spellingsOf } from "@/features/search/library-spelling";
import { hasBanglaScript } from "@/features/search/romanize";

import { marcLanguage } from "./providers/normalize";

/** By match, or by when the book first came out, or by title. Never by popularity. */
export const SEARCH_SORTS = ["relevance", "new", "old", "title"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/** What to look for in the catalogues. Empty text and null mean "any". */
export type BookSearch = {
  q: string;
  title: string;
  author: string;
  publisher: string;
  subject: string;
  /** ISO 639-1, e.g. "bn". */
  language: string | null;
  /** First published, both years included. */
  from: number | null;
  to: number | null;
  sort: SearchSort;
};

export const EMPTY_SEARCH: BookSearch = {
  q: "",
  title: "",
  author: "",
  publisher: "",
  subject: "",
  language: null,
  from: null,
  to: null,
  sort: "relevance",
};

const TEXT_FIELDS = ["q", "title", "author", "publisher", "subject"] as const;
const MIN_TEXT = 2;
/** How far ahead books are announced. */
const ANNOUNCED_YEARS = 2;

/** Years and an order alone would ask for the whole catalogue. */
export function isSearchable(search: BookSearch): boolean {
  return (
    search.language !== null ||
    TEXT_FIELDS.some((field) => search[field].trim().length >= MIN_TEXT)
  );
}

/** The search as URL parameters, leaving out what is not set. Also its cache key. */
export function searchParams(search: BookSearch): URLSearchParams {
  const params = new URLSearchParams();
  for (const field of TEXT_FIELDS) {
    const value = search[field].replace(/\s+/g, " ").trim();
    if (value) params.set(field, value);
  }
  if (search.language) params.set("language", search.language);
  if (search.from !== null) params.set("from", String(search.from));
  if (search.to !== null) params.set("to", String(search.to));
  if (search.sort !== "relevance") params.set("sort", search.sort);
  return params;
}

/** Words only: characters with a meaning in a catalogue's query language are dropped. */
function words(text: string): string {
  return text
    .replace(/[-+!(){}[\]^"~*?:\\/&|<>=]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Any of the ways a text may be spelled, as one Open Library clause. */
function anySpelling(text: string): string | null {
  const spellings = [...new Set(spellingsOf(words(text)))];
  if (spellings.length === 0) return null;
  return spellings.length === 1
    ? spellings[0]!
    : spellings.map((spelling) => `(${spelling})`).join(" OR ");
}

export type OpenLibraryQuery = {
  q: string;
  sort: Exclude<SearchSort, "relevance"> | null;
  /** Which edition of each book to show, ISO 639-1. */
  language: string | null;
};

/** The search in Open Library's query language, or null when nothing is left to ask. */
export function openLibraryQuery(
  search: BookSearch,
  thisYear = new Date().getFullYear(),
): OpenLibraryQuery | null {
  const clauses: string[] = [];
  const main = anySpelling(search.q);
  if (main) clauses.push(main);
  for (const field of ["title", "author", "publisher", "subject"] as const) {
    const clause = anySpelling(search[field]);
    if (clause) clauses.push(`${field}:(${clause})`);
  }
  const marc = marcLanguage(search.language);
  if (marc) clauses.push(`language:${marc}`);
  if (clauses.length === 0) return null;
  if (search.from !== null || search.to !== null || search.sort === "new") {
    // Mistyped years such as 2986 would otherwise lead every "newest first".
    const to = search.to ?? thisYear + ANNOUNCED_YEARS;
    clauses.push(`first_publish_year:[${search.from ?? "*"} TO ${to}]`);
  }
  const bangla = TEXT_FIELDS.some((field) => hasBanglaScript(search[field]));
  return {
    q:
      clauses.length === 1
        ? clauses[0]!
        : clauses
            .map((clause) => (clause === main ? `(${clause})` : clause))
            .join(" AND "),
    sort: search.sort === "relevance" ? null : search.sort,
    language: search.language ?? (bangla ? "bn" : null),
  };
}

export type GoogleBooksQuery = {
  q: string;
  language: string | null;
  newest: boolean;
};

/**
 * The search in Google Books' query language. Null when it cannot do what was asked:
 * it has no year filter and no other orders, and its results may not be rearranged.
 */
export function googleBooksQuery(search: BookSearch): GoogleBooksQuery | null {
  if (search.from !== null || search.to !== null) return null;
  if (search.sort === "old" || search.sort === "title") return null;
  const each = (prefix: string, text: string) =>
    words(text)
      .split(" ")
      .filter(Boolean)
      .map((word) => `${prefix}:${word}`);
  const q = [
    words(search.q),
    ...each("intitle", search.title),
    ...each("inauthor", search.author),
    ...each("inpublisher", search.publisher),
    ...each("subject", search.subject),
  ]
    .filter(Boolean)
    .join(" ");
  return q
    ? { q, language: search.language, newest: search.sort === "new" }
    : null;
}
