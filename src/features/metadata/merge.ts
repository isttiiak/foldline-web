import { bookKey } from "@/features/merge/duplicates";
import { fromLibrarySpelling } from "@/features/search/library-spelling";
import type { Json } from "@/lib/supabase/database.types";

import type { BookCandidate, ProviderIds } from "./types";

type Value = string | number | null;

function isEmpty(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** Combine two providers' views of one book: `primary` wins, `secondary` fills gaps. */
export function mergeCandidates(
  primary: BookCandidate,
  secondary: BookCandidate | null,
): BookCandidate {
  if (!secondary) return primary;
  const merged = { ...primary };
  for (const key of Object.keys(primary) as (keyof BookCandidate)[]) {
    if (isEmpty(merged[key]) && !isEmpty(secondary[key])) {
      Object.assign(merged, { [key]: secondary[key] });
    }
  }
  merged.providerIds = mergeProviderIds(
    primary.providerIds,
    secondary.providerIds,
  ) as ProviderIds;
  return merged;
}

/**
 * One catalogue's results with each book once, by ISBN or by title and first author.
 * The first record stays, unless only a later one has a cover. Records are never
 * blended: they may be different editions.
 */
export function withoutRepeats(books: readonly BookCandidate[]) {
  const kept: BookCandidate[] = [];
  const places = new Map<string, number>();
  for (const book of books) {
    const keys = [book.isbn13, bookKey(book.title, book.authors[0])].filter(
      (key): key is string => Boolean(key),
    );
    const place =
      keys.map((key) => places.get(key)).find((at) => at !== undefined) ??
      kept.length;
    const current = kept[place];
    if (!current || (!current.coverUrl && book.coverUrl)) kept[place] = book;
    for (const key of keys) places.set(key, place);
  }
  return kept;
}

/**
 * A Bengali record that libraries spelled in Latin letters, shown in Bangla script.
 * Whatever cannot be read for certain stays as it is.
 */
export function inBanglaScript(book: BookCandidate): BookCandidate {
  if (book.language !== "bn") return book;
  const read = (text: string) => fromLibrarySpelling(text) ?? text;
  const title = read(book.title);
  const authors = book.authors.map((name) => {
    const bangla = fromLibrarySpelling(name);
    // Libraries put some surnames first: "আলী, শওকত" is শওকত আলী.
    return bangla?.replace(/^([^,]+), ([^,]+)$/, "$2 $1") ?? name;
  });
  const changed =
    title !== book.title || authors.some((name, i) => name !== book.authors[i]);
  return {
    ...book,
    title,
    authors,
    subtitle: book.subtitle && read(book.subtitle),
    publisher: book.publisher && read(book.publisher),
    ...(changed && {
      asListed: { title: book.title, authors: book.authors },
    }),
  };
}

/** The Latin spelling of a title shown in Bangla script instead. */
export function listedTitle(book: BookCandidate | null): string | null {
  const listed = book?.asListed?.title;
  return listed && listed !== book.title ? listed : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deep-merge provider id maps; the incoming ids win, other providers are kept. */
export function mergeProviderIds(
  current: unknown,
  incoming: ProviderIds,
): Json {
  const base: Record<string, unknown> = isObject(current) ? { ...current } : {};
  for (const [provider, ids] of Object.entries(incoming)) {
    if (!ids) continue;
    const existing = isObject(base[provider]) ? base[provider] : {};
    const defined = Object.fromEntries(
      Object.entries(ids).filter(([, value]) => value !== undefined),
    );
    base[provider] = { ...existing, ...defined };
  }
  return base as Json;
}

/**
 * The fields enrichment may change: never a locked field (manual edits win), never
 * with an empty value, and only where the value actually differs. Fields listed in
 * `fillOnly` are set only while empty (identifiers such as ISBNs).
 */
export function enrichmentPatch<T extends Record<string, Value>>({
  current,
  incoming,
  locks,
  fillOnly = [],
}: {
  current: Partial<Record<keyof T, unknown>>;
  incoming: T;
  locks: readonly string[];
  fillOnly?: readonly (keyof T)[];
}): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(incoming) as (keyof T & string)[]) {
    const value = incoming[key];
    if (isEmpty(value) || locks.includes(key)) continue;
    if (fillOnly.includes(key) && !isEmpty(current[key])) continue;
    if (current[key] === value) continue;
    patch[key] = value;
  }
  return patch;
}

/** Edition columns a provider can fill. Edition title/subtitle are user overrides. */
export function editionFieldsFrom(candidate: BookCandidate) {
  return {
    publisher: candidate.publisher,
    published_date: candidate.publishedDate,
    page_count: candidate.pageCount,
    language: candidate.language,
    isbn_10: candidate.isbn10,
    isbn_13: candidate.isbn13,
    cover_url: candidate.coverUrl,
  };
}

export const EDITION_FILL_ONLY = ["isbn_10", "isbn_13"] as const;

/** Work columns a provider can fill. */
export function workFieldsFrom(candidate: BookCandidate) {
  return {
    title: candidate.title,
    title_romanized: listedTitle(candidate),
    subtitle: candidate.subtitle,
    description: candidate.description,
  };
}

export const WORK_FILL_ONLY = ["title_romanized"] as const;

/** Lock the fields a person just edited by hand, so enrichment leaves them alone. */
export function lockFields(
  locks: readonly string[],
  edited: readonly string[],
): string[] {
  return [...new Set([...locks, ...edited])].sort();
}
