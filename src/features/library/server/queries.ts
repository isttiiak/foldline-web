import "server-only";

import { showsCatalogueCover } from "@/features/covers/designs";
import { signedCoverUrls } from "@/features/books/server/covers";
import type { EditionFormat, ReadState } from "@/features/books/schemas";
import type { ProgressUnit } from "@/features/progress/fraction";
import { newestReadFirst } from "@/features/reads/order";
import {
  applyLibraryView,
  countByState,
  PAGE_SIZE,
  type LibraryParams,
  type LibraryRow,
  type StateCounts,
} from "@/features/library/query";
import { searchRank } from "@/features/search/match";
import { getBookLinks, getTags } from "@/features/shelves/server/queries";
import { fetchAllPages } from "@/lib/supabase/paginate";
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

const WORKS_SELECT = `id, title, title_romanized, original_title, subtitle, series_name, series_position, created_at,
  work_authors(position, role, authors(name)),
  editions!editions_work_id_user_id_fkey(id, format, isbn_10, isbn_13, page_count, duration_minutes, cover_url, cover_storage_path, cover_design, field_locks, created_at),
  reads(id, state, edition_id, rating, reflection, created_at, started_on, finished_on, stopped_on,
        progress_events(unit, value, fraction, occurred_at))`;

/** Each read's custom status. Read on its own so the library loads without it. */
async function readStatuses(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Map<string, string>> {
  const { data, error } = await fetchAllPages((from, to) =>
    supabase
      .from("reads")
      .select("id, custom_status_id")
      .not("custom_status_id", "is", null)
      .order("id")
      .range(from, to),
  );
  if (error) console.error(`[library] statuses read failed: ${error.message}`);
  return new Map(
    data.flatMap((read) =>
      read.custom_status_id ? [[read.id, read.custom_status_id]] : [],
    ),
  );
}

/**
 * The reader's books for the library page: searched, filtered and sorted. State
 * lives on a work's latest read, and search runs in memory with Bengali-aware
 * phonetic matching across titles, metadata, authors, ISBNs, and tags.
 */
export async function getLibrary(params: LibraryParams): Promise<Library> {
  const empty: Library = {
    books: [],
    total: 0,
    hasMore: false,
    counts: countByState([]),
    hasBooks: false,
    seriesNames: [],
  };
  const supabase = await createClient();

  const linksRead = getBookLinks(supabase);
  const tagsRead = getTags(supabase);
  const statusesRead = readStatuses(supabase);
  const { data, error } = await fetchAllPages((from, to) =>
    supabase
      .from("works")
      .select(WORKS_SELECT)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .order("occurred_at", {
        referencedTable: "reads.progress_events",
        ascending: false,
      })
      .limit(1, { referencedTable: "reads.progress_events" })
      .range(from, to),
  );
  if (error) {
    console.error(`[library] read failed: ${error.message}`);
    return empty;
  }

  const [{ tagsByWork, shelvesByWork }, allTags, statuses] = await Promise.all([
    linksRead,
    tagsRead,
    statusesRead,
  ]);
  const tagNamesById = new Map(allTags.map((tag) => [tag.id, tag.name]));

  const rows: (LibraryRow & {
    searchRank: number | null;
    readId: string | null;
    format: EditionFormat | null;
    pageCount: number | null;
    durationMinutes: number | null;
    startedOn: string | null;
    latestRating: number | null;
    latestReflection: string | null;
    lastProgress: ShelfBook["lastProgress"];
  })[] = data.map((work) => {
    const latestRead = [...work.reads].sort(newestReadFirst)[0];
    const editions = [...work.editions].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );
    // The edition being read first, then any edition with a cover.
    const preferred = editions.find((e) => e.id === latestRead?.edition_id);
    const edition = preferred ?? editions[0];
    const withCover = [preferred, ...editions].find(
      (e) =>
        e?.cover_storage_path ||
        (e?.cover_url && showsCatalogueCover(e.field_locks)),
    );
    const design = edition?.cover_design ?? null;
    const authors = [...work.work_authors]
      .filter((credit) => credit.role === "author")
      .sort((a, b) => a.position - b.position)
      .map((credit) => credit.authors?.name)
      .filter((name): name is string => Boolean(name));
    const latestEntry = latestRead?.progress_events[0];
    const fraction = latestEntry?.fraction ?? null;
    const ratings = work.reads.flatMap((r) => (r.rating ? [r.rating] : []));
    const finished = work.reads.flatMap((r) =>
      r.finished_on ? [r.finished_on] : [],
    );
    const tagIds = tagsByWork.get(work.id) ?? [];
    const tags = tagIds.flatMap((id) => {
      const name = tagNamesById.get(id);
      return name ? [name] : [];
    });
    const isbns = editions.flatMap((e) => [
      ...(e.isbn_13 ? [e.isbn_13] : []),
      ...(e.isbn_10 ? [e.isbn_10] : []),
    ]);

    return {
      id: work.id,
      title: work.title,
      authors,
      coverPath: withCover?.cover_storage_path ?? null,
      coverUrl: withCover?.cover_storage_path
        ? null
        : (withCover?.cover_url ?? null),
      coverDesign: design,
      state: latestRead?.state ?? null,
      fraction: fraction === null ? null : Number(fraction),
      rating: ratings.length > 0 ? Math.max(...ratings) : null,
      finishedOn: finished.length > 0 ? finished.sort().at(-1)! : null,
      createdAt: work.created_at,
      formats: [...new Set(editions.map((e) => e.format))],
      tagIds,
      shelfIds: shelvesByWork.get(work.id) ?? [],
      statusId: latestRead ? (statuses.get(latestRead.id) ?? null) : null,
      seriesName: work.series_name,
      seriesPosition:
        work.series_position === null ? null : Number(work.series_position),
      readId: latestRead?.id ?? null,
      format: edition?.format ?? null,
      pageCount: edition?.page_count ?? null,
      durationMinutes: edition?.duration_minutes ?? null,
      startedOn: latestRead?.started_on ?? null,
      latestRating: latestRead?.rating ?? null,
      latestReflection:
        latestRead?.state === "reading"
          ? (latestRead.reflection ?? null)
          : null,
      lastProgress: latestEntry
        ? {
            unit: latestEntry.unit,
            value: Number(latestEntry.value),
            fraction:
              latestEntry.fraction === null
                ? null
                : Number(latestEntry.fraction),
          }
        : null,
      searchRank: params.q
        ? searchRank(
            {
              title: work.title,
              titleRomanized: work.title_romanized,
              originalTitle: work.original_title,
              subtitle: work.subtitle,
              seriesName: work.series_name,
              authors,
              isbns,
              tags,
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
    ? rows
        .filter((row) => row.searchRank !== null)
        .sort((a, b) => a.searchRank! - b.searchRank!)
    : rows;
  const { books: all, counts } = applyLibraryView(searched, params);
  const visible = all.slice(0, params.pages * PAGE_SIZE);

  const signed = await signedCoverUrls(
    supabase,
    visible.flatMap((row) => (row.coverPath ? [row.coverPath] : [])),
  );
  return {
    books: visible.map((row) => ({
      id: row.id,
      title: row.title,
      authors: row.authors,
      coverSrc: row.coverPath
        ? (signed.get(row.coverPath) ?? null)
        : row.coverUrl,
      coverDesign: row.coverDesign,
      state: row.state,
      fraction: row.fraction,
      seriesName: row.seriesName,
      seriesPosition: row.seriesPosition,
      readId: row.readId,
      format: row.format,
      pageCount: row.pageCount,
      durationMinutes: row.durationMinutes,
      startedOn: row.startedOn,
      rating: row.latestRating,
      reflection: row.latestReflection,
      lastProgress: row.lastProgress,
    })),
    total: all.length,
    hasMore: all.length > visible.length,
    counts,
    hasBooks: rows.length > 0,
    seriesNames,
  };
}
