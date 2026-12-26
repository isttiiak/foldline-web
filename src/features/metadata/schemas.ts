import { z } from "zod";

import { toIsbn13 } from "./isbn";
import { marcLanguage } from "./providers/normalize";
import { type BookSearch, isSearchable, SEARCH_SORTS } from "./search";

/*
 * Provider responses are read leniently: a field of an unexpected shape becomes
 * undefined instead of failing the whole record.
 */
const lenient = <T extends z.ZodType>(schema: T) =>
  schema.optional().catch(undefined);

const strings = lenient(z.array(z.string()));
const text = lenient(z.string());
const count = lenient(z.number().int().positive());

// Open Library ---------------------------------------------------------------------------

export const openLibraryEditionSchema = z.object({
  key: text,
  title: text,
  subtitle: text,
  publishers: strings,
  publish_date: text,
  number_of_pages: count,
  covers: lenient(z.array(z.number())),
  languages: lenient(z.array(z.object({ key: z.string() }))),
  isbn_10: strings,
  isbn_13: strings,
  works: lenient(z.array(z.object({ key: z.string() }))),
  description: lenient(z.union([z.string(), z.object({ value: z.string() })])),
});
export type OpenLibraryEdition = z.infer<typeof openLibraryEditionSchema>;

/** The edition of a search result that fits the search best. */
const openLibrarySearchEditionSchema = z.object({
  key: text,
  title: text,
  subtitle: text,
  language: strings,
  publisher: strings,
  publish_date: strings,
  cover_i: lenient(z.number()),
  isbn: strings,
  number_of_pages: count,
});

export const openLibrarySearchDocSchema = z.object({
  key: text,
  title: text,
  subtitle: text,
  author_name: strings,
  author_key: strings,
  cover_i: lenient(z.number()),
  first_publish_year: lenient(z.number()),
  isbn: strings,
  number_of_pages_median: count,
  language: strings,
  publisher: strings,
  editions: lenient(
    z.object({ docs: z.array(openLibrarySearchEditionSchema) }),
  ),
});
export type OpenLibrarySearchDoc = z.infer<typeof openLibrarySearchDocSchema>;

/** Records are parsed one by one so a single odd record cannot hide the rest. */
export const openLibrarySearchSchema = z.object({
  docs: z.array(z.unknown()).catch([]),
});

const note = lenient(z.union([z.string(), z.object({ value: z.string() })]));

/** A work's own record. One that was merged into another says where it went. */
export const openLibraryWorkSchema = z.object({
  description: note,
  subjects: strings,
  type: lenient(z.object({ key: z.string() })),
  location: text,
});

export const openLibraryAuthorSchema = z.object({
  name: text,
  bio: note,
  birth_date: text,
  death_date: text,
  photos: lenient(z.array(z.number())),
  links: lenient(z.array(z.object({ url: z.string() }))),
  type: lenient(z.object({ key: z.string() })),
  location: text,
});
export type OpenLibraryAuthor = z.infer<typeof openLibraryAuthorSchema>;

// Google Books ---------------------------------------------------------------------------

export const googleBooksVolumeSchema = z.object({
  id: z.string(),
  volumeInfo: z.object({
    title: text,
    subtitle: text,
    authors: strings,
    publisher: text,
    publishedDate: text,
    description: text,
    industryIdentifiers: lenient(
      z.array(z.object({ type: z.string(), identifier: z.string() })),
    ),
    pageCount: count,
    language: text,
    imageLinks: lenient(z.object({ thumbnail: text, smallThumbnail: text })),
  }),
});
export type GoogleBooksVolume = z.infer<typeof googleBooksVolumeSchema>;

export const googleBooksSearchSchema = z.object({
  items: z.array(z.unknown()).catch([]).default([]),
});

// Route input ----------------------------------------------------------------------------

const searchText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value ?? "");
const searchYear = z
  .string()
  .regex(/^\d{4}$/)
  .transform(Number)
  .nullish()
  .transform((value) => value ?? null);

/** `?q=&title=&author=&publisher=&subject=&language=&from=&to=&sort=`, each optional. */
export const bookSearchSchema = z
  .object({
    q: searchText(200),
    title: searchText(200),
    author: searchText(200),
    publisher: searchText(200),
    subject: searchText(100),
    language: z
      .string()
      .refine((code) => marcLanguage(code) !== null)
      .nullish()
      .transform((value) => value ?? null),
    from: searchYear,
    to: searchYear,
    sort: z
      .enum(SEARCH_SORTS)
      .nullish()
      .transform((value) => value ?? "relevance"),
  })
  .refine(isSearchable) satisfies z.ZodType<BookSearch>;

/** Any ISBN-10/13 spelling, normalised to a valid ISBN-13. */
export const isbnParamSchema = z
  .string()
  .max(40)
  .transform((value, ctx) => {
    const isbn = toIsbn13(value);
    if (!isbn) {
      ctx.addIssue({ code: "custom", message: "invalid ISBN" });
      return z.NEVER;
    }
    return isbn;
  });
