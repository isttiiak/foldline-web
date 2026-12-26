import { isValidIsbn10, isValidIsbn13, normalizeIsbn } from "../isbn";
import {
  type OpenLibraryEdition,
  type OpenLibrarySearchDoc,
  openLibrarySearchDocSchema,
} from "../schemas";
import type { OpenLibraryQuery } from "../search";
import type { BookCandidate } from "../types";
import { clean, languageCode, plainText } from "./normalize";

export const OPEN_LIBRARY_ORIGIN = "https://openlibrary.org";

const SEARCH_FIELDS = [
  "key",
  "title",
  "subtitle",
  "author_name",
  "author_key",
  "cover_i",
  "first_publish_year",
  "isbn",
  "number_of_pages_median",
  "language",
  "publisher",
].join(",");

/** The same, with the one edition of each book that fits the search best. */
const SEARCH_FIELDS_WITH_EDITION = [
  SEARCH_FIELDS,
  "editions",
  ...[
    "key",
    "title",
    "subtitle",
    "language",
    "publisher",
    "publish_date",
    "cover_i",
    "isbn",
    "number_of_pages",
  ].map((field) => `editions.${field}`),
].join(",");

export function openLibraryIsbnUrl(isbn13: string): string {
  return `${OPEN_LIBRARY_ORIGIN}/isbn/${isbn13}.json`;
}

/** The work-level record for an ISBN (author names live here, not on the edition). */
export function openLibraryIsbnSearchUrl(isbn13: string): string {
  const params = new URLSearchParams({
    isbn: isbn13,
    fields: SEARCH_FIELDS,
    limit: "1",
  });
  return `${OPEN_LIBRARY_ORIGIN}/search.json?${params}`;
}

export function openLibrarySearchUrl(
  query: OpenLibraryQuery,
  limit = 20,
  page = 1,
): string {
  const params = new URLSearchParams({
    q: query.q,
    fields: SEARCH_FIELDS_WITH_EDITION,
    limit: String(limit),
  });
  if (page > 1) params.set("page", String(page));
  if (query.sort) params.set("sort", query.sort);
  if (query.language) params.set("lang", query.language);
  return `${OPEN_LIBRARY_ORIGIN}/search.json?${params}`;
}

export function openLibraryRecordUrl(kind: "works" | "authors", id: string) {
  return `${OPEN_LIBRARY_ORIGIN}/${kind}/${id}.json`;
}

export function openLibraryPhotoUrl(
  photoId: number | undefined,
): string | null {
  return photoId && photoId > 0
    ? `https://covers.openlibrary.org/a/id/${photoId}-M.jpg`
    : null;
}

export function openLibraryCoverUrl(
  coverId: number | undefined,
): string | null {
  // Open Library uses -1 for "no cover".
  return coverId && coverId > 0
    ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`
    : null;
}

/** "/works/OL45883W" -> "OL45883W" */
export function olid(key: string | undefined): string | undefined {
  return key?.split("/").filter(Boolean).pop();
}

function firstIsbn(
  values: string[] | undefined,
  valid: (v: string) => boolean,
) {
  for (const value of values ?? []) {
    const isbn = normalizeIsbn(value);
    if (valid(isbn)) return isbn;
  }
  return null;
}

/** The value of a list with exactly one: a work lists every edition's, in no order. */
function only(values: string[] | undefined): string | undefined {
  return values?.length === 1 ? values[0] : undefined;
}

/** A title as catalogued, without the "=" or "/" that led on to another field. */
function printedTitle(title: string | undefined): string | null {
  return clean(title?.replace(/[\s=/:;,]+$/, ""), 1000);
}

/**
 * One search result as a candidate: the work, described by the edition that fits the
 * search. Details of other editions are never mixed in. `language` is the one looked
 * for, for editions in several.
 */
export function mapOpenLibraryDoc(
  doc: OpenLibrarySearchDoc,
  language: string | null = null,
): BookCandidate | null {
  const edition = doc.editions?.docs[0];
  const title = printedTitle(edition?.title) ?? printedTitle(doc.title);
  if (!title) return null;
  const languages = edition?.language?.map(languageCode) ?? [];
  const firstPublished = doc.first_publish_year ?? null;
  return {
    provider: "openlibrary",
    providerIds: {
      openlibrary: {
        work: olid(doc.key),
        ...(edition?.key && { edition: olid(edition.key) }),
      },
    },
    title,
    subtitle: clean(edition ? edition.subtitle : doc.subtitle, 1000),
    authors: (doc.author_name ?? [])
      .map((name) => clean(name, 500))
      .filter((name): name is string => name !== null),
    description: null,
    publisher: clean(
      edition ? edition.publisher?.[0] : only(doc.publisher),
      500,
    ),
    publishedDate:
      clean(edition?.publish_date?.[0], 50) ??
      (firstPublished ? String(firstPublished) : null),
    firstPublished,
    pageCount: edition
      ? (edition.number_of_pages ?? null)
      : (doc.number_of_pages_median ?? null),
    language: edition
      ? (languages.find((code) => code === language) ?? languages[0] ?? null)
      : languageCode(only(doc.language)),
    isbn10: firstIsbn(edition ? edition.isbn : doc.isbn, isValidIsbn10),
    isbn13: firstIsbn(edition ? edition.isbn : doc.isbn, isValidIsbn13),
    coverUrl:
      openLibraryCoverUrl(edition?.cover_i) ?? openLibraryCoverUrl(doc.cover_i),
  };
}

/** Parse search.json docs one by one, dropping records that do not fit. */
export function mapOpenLibraryDocs(
  docs: unknown[],
  language: string | null = null,
): BookCandidate[] {
  return docs.flatMap((raw) => {
    const parsed = openLibrarySearchDocSchema.safeParse(raw);
    const candidate = parsed.success
      ? mapOpenLibraryDoc(parsed.data, language)
      : null;
    return candidate ? [candidate] : [];
  });
}

/**
 * An ISBN lookup: the edition record, completed with author names (and a title if
 * the edition lacks one) from the matching work.
 */
export function mapOpenLibraryEdition(
  edition: OpenLibraryEdition,
  work: OpenLibrarySearchDoc | undefined,
): BookCandidate | null {
  const title = clean(edition.title, 1000) ?? clean(work?.title, 1000);
  if (!title) return null;
  const description =
    typeof edition.description === "string"
      ? edition.description
      : edition.description?.value;
  return {
    provider: "openlibrary",
    providerIds: {
      openlibrary: {
        work: olid(edition.works?.[0]?.key) ?? olid(work?.key),
        edition: olid(edition.key),
      },
    },
    title,
    subtitle: clean(edition.subtitle, 1000),
    authors: (work?.author_name ?? [])
      .map((name) => clean(name, 500))
      .filter((name): name is string => name !== null),
    description: plainText(description),
    publisher: clean(edition.publishers?.[0], 500),
    publishedDate: clean(edition.publish_date, 50),
    pageCount: edition.number_of_pages ?? null,
    language: languageCode(olid(edition.languages?.[0]?.key)),
    isbn10: firstIsbn(edition.isbn_10, isValidIsbn10),
    isbn13: firstIsbn(edition.isbn_13, isValidIsbn13),
    coverUrl: openLibraryCoverUrl(edition.covers?.[0] ?? work?.cover_i),
  };
}
