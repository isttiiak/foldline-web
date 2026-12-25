import { z } from "zod";

import {
  BOOK_LIMITS,
  EDITION_FORMATS,
  READ_STATES,
  type EditionFormat,
  type ReadState,
} from "@/features/books/schemas";
import { MAX_BOOKS } from "@/lib/limits";

export const SORTS = [
  "added",
  "title",
  "author",
  "finished",
  "rating",
] as const;
export type LibrarySort = (typeof SORTS)[number];

export const PAGE_SIZE = 60;
/** "Show more" can reach the last book of the fullest library. */
export const MAX_PAGES = Math.ceil(MAX_BOOKS / PAGE_SIZE);
const MAX_QUERY_LENGTH = 100;

/** One value from a URL query entry (`?a=1&a=2` gives the first). */
const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);

const optionalId = z.preprocess(first, z.uuid().optional().catch(undefined));

const optionalSeries = z.preprocess(
  first,
  z.string().trim().min(1).max(BOOK_LIMITS.series).optional().catch(undefined),
);

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(first, z.enum(values).optional().catch(undefined));

/** What the library page reads from the URL; anything invalid falls back to the default. */
export const libraryParamsSchema = z.object({
  q: z.preprocess(
    first,
    z.string().trim().max(MAX_QUERY_LENGTH).catch("").default(""),
  ),
  state: optionalEnum(READ_STATES),
  format: optionalEnum(EDITION_FORMATS),
  /** A tag, a manual shelf and a custom status, each by id. */
  tag: optionalId,
  shelf: optionalId,
  status: optionalId,
  series: optionalSeries,
  sort: z.preprocess(first, z.enum(SORTS).catch("added").default("added")),
  pages: z.preprocess(
    first,
    z.coerce.number().int().min(1).max(MAX_PAGES).catch(1).default(1),
  ),
});

export type LibraryParams = z.infer<typeof libraryParamsSchema>;

export function parseLibraryParams(
  raw: Record<string, string | string[] | undefined>,
): LibraryParams {
  return libraryParamsSchema.parse(raw);
}

/** What filtering, sorting and counting need to know about a book. */
export type LibraryRow = {
  id: string;
  title: string;
  /** Only known when searching or sorting by author. */
  authors: string[];
  state: ReadState | null;
  /** The best rating across reads, 1-10. */
  rating: number | null;
  /** The latest finish date across reads (YYYY-MM-DD). */
  finishedOn: string | null;
  createdAt: string;
  formats: EditionFormat[];
  tagIds: string[];
  /** Manual shelves the book is on. */
  shelfIds: string[];
  /** The custom status of the latest read. */
  statusId: string | null;
  seriesName: string | null;
  seriesPosition: number | null;
};

export type StateCounts = Record<ReadState | "all", number>;

const collator = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});

/** Newest first among books that have the value; books without it come last. */
function byValueDesc(a: string | number | null, b: string | number | null) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? 1 : -1;
}

const byAdded = (a: LibraryRow, b: LibraryRow) =>
  b.createdAt.localeCompare(a.createdAt);

/** Series order ascending; books without a position come last. */
function bySeriesPosition(a: LibraryRow, b: LibraryRow) {
  if (a.seriesPosition === b.seriesPosition) return 0;
  if (a.seriesPosition === null) return 1;
  if (b.seriesPosition === null) return -1;
  return a.seriesPosition - b.seriesPosition;
}

const COMPARERS: Record<LibrarySort, (a: LibraryRow, b: LibraryRow) => number> =
  {
    added: byAdded,
    title: (a, b) => collator.compare(a.title, b.title),
    author: (a, b) => {
      // Books without a credited author come last.
      const left = a.authors[0];
      const right = b.authors[0];
      if (!left || !right) return Number(!left) - Number(!right);
      return collator.compare(left, right);
    },
    finished: (a, b) => byValueDesc(a.finishedOn, b.finishedOn),
    rating: (a, b) => byValueDesc(a.rating, b.rating),
  };

export function countByState(rows: LibraryRow[]): StateCounts {
  const counts = { all: rows.length } as StateCounts;
  for (const state of READ_STATES) counts[state] = 0;
  for (const row of rows) if (row.state) counts[row.state] += 1;
  return counts;
}

/**
 * The library the reader asked for. Counts describe the format, tag, shelf and
 * status filters (and search, applied before this) so each state chip says how
 * many books it shows.
 */
export function applyLibraryView<T extends LibraryRow>(
  rows: T[],
  params: Pick<LibraryParams, "state" | "format" | "sort"> &
    Partial<Pick<LibraryParams, "tag" | "shelf" | "status" | "series">>,
): { books: T[]; counts: StateCounts } {
  const seriesFilter = params.series?.trim().toLocaleLowerCase();
  const inFormat = rows.filter(
    (row) =>
      (!params.format || row.formats.includes(params.format)) &&
      (!params.tag || row.tagIds.includes(params.tag)) &&
      (!params.shelf || row.shelfIds.includes(params.shelf)) &&
      (!params.status || row.statusId === params.status) &&
      (!seriesFilter ||
        row.seriesName?.trim().toLocaleLowerCase() === seriesFilter),
  );
  const inState = params.state
    ? inFormat.filter((row) => row.state === params.state)
    : inFormat;
  // Ties fall back to newest added so the order never jumps around.
  const compare = COMPARERS[params.sort];
  const books = [...inState].sort((a, b) =>
    seriesFilter && params.sort === "added"
      ? bySeriesPosition(a, b) ||
        collator.compare(a.title, b.title) ||
        byAdded(a, b)
      : compare(a, b) || byAdded(a, b),
  );
  return { books, counts: countByState(inFormat) };
}

/** A user's search text made safe as the middle of an `ilike` pattern. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, "\\$&")}%`;
}

/** The URL query string for a view; defaults are left out to keep links short. */
export function libraryHref(params: Partial<LibraryParams>): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.state) search.set("state", params.state);
  if (params.format) search.set("format", params.format);
  if (params.tag) search.set("tag", params.tag);
  if (params.shelf) search.set("shelf", params.shelf);
  if (params.status) search.set("status", params.status);
  if (params.series) search.set("series", params.series);
  if (params.sort && params.sort !== "added") search.set("sort", params.sort);
  if (params.pages && params.pages > 1)
    search.set("pages", String(params.pages));
  const query = search.toString();
  return query ? `/app?${query}` : "/app";
}
