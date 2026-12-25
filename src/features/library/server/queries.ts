import "server-only";

import { showsCatalogueCover } from "@/features/covers/designs";
import { signedCoverUrls } from "@/features/books/server/covers";
import type { EditionFormat, ReadState } from "@/features/books/schemas";
import type { ProgressUnit } from "@/features/progress/fraction";
import { newestReadFirst } from "@/features/reads/order";
import {
  applyLibraryView,
  PAGE_SIZE,
  type LibraryParams,
  type LibraryRow,
  type StateCounts,
} from "@/features/library/query";
import { searchRank } from "@/features/search/match";
import { getBookLinks, getTags } from "@/features/shelves/server/queries";
import { chunkItems, fetchAllPages } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";

export type ShelfBook = {
  id: string;
  title: string;
  authors: string[];
  coverSrc: string | null;
  coverDesign: string | null;
  state: ReadState | null;
  /** 0..1 from the latest progress entry of the latest read, when known. */
  fraction: number | null;
  seriesName: string | null;
  seriesPosition: number | null;
  /** Current read and edition details for quick shelf progress logging. */
  readId: string | null;
  format: EditionFormat | null;
  pageCount: number | null;
  durationMinutes: number | null;
  startedOn: string | null;
  rating: number | null;
  reflection: string | null;
  lastProgress: {
    unit: ProgressUnit;
    value: number;
    fraction: number | null;
  } | null;
};

export type Library = {
  books: ShelfBook[];
  /** Books matching the search, format and state. */
  total: number;
  hasMore: boolean;
  counts: StateCounts;
  /** Whether the reader has any books at all, whatever they searched for. */
  hasBooks: boolean;
  /** Distinct series names in the library, sorted alphabetically. */
  seriesNames: string[];
};

type Client = Awaited<ReturnType<typeof createClient>>;

/** Books read in full per request, to keep the address short. */
const DETAILS_PER_READ = 100;

/** Every book, with only what filtering, sorting and counting need. */
function readIndex(supabase: Client) {
  return fetchAllPages((from, to) =>
    supabase
      .from("works")
      .select(
        `id, title, series_name, series_position, created_at,
         editions!editions_work_id_user_id_fkey(format),
         reads(state, rating, custom_status_id, created_at, started_on, finished_on, stopped_on)`,
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
  );
}

type Words = {
  titleRomanized: string | null;
  originalTitle: string | null;
  subtitle: string | null;
  authors: string[];
  isbns: string[];
};

/** The words of every book, for a search or the author order. */
async function readWords(supabase: Client): Promise<Map<string, Words>> {
  const { data, error } = await fetchAllPages((from, to) =>
    supabase
      .from("works")
      .select(
        `id, title_romanized, original_title, subtitle,
         work_authors(position, role, authors(name)),
         editions!editions_work_id_user_id_fkey(isbn_10, isbn_13)`,
      )
      .order("id")
      .range(from, to),
  );
  if (error) throw new Error(`[library] words read failed: ${error.message}`);
  return new Map(
    data.map((work) => [
      work.id,
      {
        titleRomanized: work.title_romanized,
        originalTitle: work.original_title,
        subtitle: work.subtitle,
        authors: authorNames(work.work_authors),
        isbns: work.editions.flatMap((e) =>
          [e.isbn_13, e.isbn_10].filter((isbn) => isbn !== null),
        ),
      },
    ]),
  );
}

/** The books on screen in full: covers, authors, the current read and its progress. */
async function readDetails(supabase: Client, ids: string[]) {
  const pages = await Promise.all(
    chunkItems(ids, DETAILS_PER_READ).map((chunk) =>
      supabase
        .from("works")
        .select(
          `id, title, series_name, series_position,
           work_authors(position, role, authors(name)),
           editions!editions_work_id_user_id_fkey(id, format, page_count, duration_minutes, cover_url, cover_storage_path, cover_design, field_locks, created_at),
           reads(id, state, edition_id, rating, reflection, created_at, started_on, finished_on, stopped_on,
                 progress_events(unit, value, fraction, occurred_at))`,
        )
        .in("id", chunk)
        .order("occurred_at", {
          referencedTable: "reads.progress_events",
          ascending: false,
        })
        .limit(1, { referencedTable: "reads.progress_events" }),
    ),
  );
  return pages.flatMap(({ data, error }) => {
    if (error) {
      throw new Error(`[library] details read failed: ${error.message}`);
    }
    return data;
  });
}

type WorkDetails = Awaited<ReturnType<typeof readDetails>>[number];

function authorNames(credits: WorkDetails["work_authors"]): string[] {
  return [...credits]
    .filter((credit) => credit.role === "author")
    .sort((a, b) => a.position - b.position)
    .map((credit) => credit.authors?.name)
    .filter((name): name is string => Boolean(name));
}

const toNumber = (value: number | string | null) =>
  value === null ? null : Number(value);

/** A book as its card shows it, with its cover photo still to be signed. */
function toShelfBook(
  work: WorkDetails,
): ShelfBook & { coverPath: string | null } {
  const read = [...work.reads].sort(newestReadFirst)[0];
  const editions = [...work.editions].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  // The edition being read first, then any edition with a cover.
  const preferred = editions.find((e) => e.id === read?.edition_id);
  const edition = preferred ?? editions[0];
  const withCover = [preferred, ...editions].find(
    (e) =>
      e?.cover_storage_path ||
      (e?.cover_url && showsCatalogueCover(e.field_locks)),
  );
  const coverPath = withCover?.cover_storage_path ?? null;
  const entry = read?.progress_events[0];
  const fraction = toNumber(entry?.fraction ?? null);

  return {
    id: work.id,
    title: work.title,
    authors: authorNames(work.work_authors),
    coverPath,
    coverSrc: coverPath ? null : (withCover?.cover_url ?? null),
    coverDesign: edition?.cover_design ?? null,
    state: read?.state ?? null,
    fraction,
    seriesName: work.series_name,
    seriesPosition: toNumber(work.series_position),
    readId: read?.id ?? null,
    format: edition?.format ?? null,
    pageCount: edition?.page_count ?? null,
    durationMinutes: edition?.duration_minutes ?? null,
    startedOn: read?.started_on ?? null,
    rating: read?.rating ?? null,
    reflection: read?.state === "reading" ? read.reflection : null,
    lastProgress: entry
      ? { unit: entry.unit, value: Number(entry.value), fraction }
      : null,
  };
}

/**
 * The reader's books for the library page: searched, filtered and sorted. It reads
 * a slim row for every book, and only the books on screen in full. Search runs in
 * memory with Bengali-aware phonetic matching across titles, metadata, authors,
 * ISBNs, and tags. Throws when the books cannot be read: an empty shelf must only
 * ever mean "no books yet".
 */
export async function getLibrary(params: LibraryParams): Promise<Library> {
  const supabase = await createClient();
  const [index, words, links, allTags] = await Promise.all([
    readIndex(supabase),
    params.q || params.sort === "author" ? readWords(supabase) : null,
    params.q || params.tag || params.shelf ? getBookLinks(supabase) : null,
    params.q ? getTags(supabase) : [],
  ]);
  if (index.error) {
    throw new Error(`[library] read failed: ${index.error.message}`);
  }
  const tagNamesById = new Map(allTags.map((tag) => [tag.id, tag.name]));

  const rows = index.data.map((work): LibraryRow & { rank: number | null } => {
    const read = [...work.reads].sort(newestReadFirst)[0];
    const ratings = work.reads.flatMap((r) => (r.rating ? [r.rating] : []));
    const finished = work.reads.flatMap((r) =>
      r.finished_on ? [r.finished_on] : [],
    );
    const tagIds = links?.tagsByWork.get(work.id) ?? [];
    const bookWords = words?.get(work.id);
    return {
      id: work.id,
      title: work.title,
      authors: bookWords?.authors ?? [],
      state: read?.state ?? null,
      rating: ratings.length > 0 ? Math.max(...ratings) : null,
      finishedOn: finished.sort().at(-1) ?? null,
      createdAt: work.created_at,
      formats: [...new Set(work.editions.map((e) => e.format))],
      tagIds,
      shelfIds: links?.shelvesByWork.get(work.id) ?? [],
      statusId: read?.custom_status_id ?? null,
      seriesName: work.series_name,
      seriesPosition: toNumber(work.series_position),
      rank: params.q
        ? searchRank(
            {
              title: work.title,
              titleRomanized: bookWords?.titleRomanized ?? null,
              originalTitle: bookWords?.originalTitle ?? null,
              subtitle: bookWords?.subtitle ?? null,
              seriesName: work.series_name,
              authors: bookWords?.authors ?? [],
              isbns: bookWords?.isbns ?? [],
              tags: tagIds.flatMap((id) => tagNamesById.get(id) ?? []),
            },
            params.q,
          )
        : 0,
    };
  });

  const seriesCollator = new Intl.Collator(undefined, { sensitivity: "base" });
  const seriesMap = new Map<string, string>();
  for (const row of rows) {
    const trimmed = row.seriesName?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase();
    if (!seriesMap.has(key)) seriesMap.set(key, trimmed);
  }
  const seriesNames = [...seriesMap.values()].sort((a, b) =>
    seriesCollator.compare(a, b),
  );

  const searched = params.q
    ? rows.filter((row) => row.rank !== null).sort((a, b) => a.rank! - b.rank!)
    : rows;
  const { books: all, counts } = applyLibraryView(searched, params);
  const visible = all.slice(0, params.pages * PAGE_SIZE);
  const details = new Map(
    (
      await readDetails(
        supabase,
        visible.map((row) => row.id),
      )
    ).map((work) => [work.id, toShelfBook(work)]),
  );
  // A book removed between the two reads is simply left out.
  const shown = visible.flatMap((row) => details.get(row.id) ?? []);
  const signed = await signedCoverUrls(
    supabase,
    shown.flatMap((book) => (book.coverPath ? [book.coverPath] : [])),
  );

  return {
    books: shown.map(({ coverPath, ...book }) => ({
      ...book,
      coverSrc: coverPath ? (signed.get(coverPath) ?? null) : book.coverSrc,
    })),
    total: all.length,
    hasMore: all.length > visible.length,
    counts,
    hasBooks: rows.length > 0,
    seriesNames,
  };
}
