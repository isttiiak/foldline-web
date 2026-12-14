import "server-only";

import { newestReadFirst } from "@/features/reads/order";
import { getBookLinks, getTags } from "@/features/shelves/server/queries";
import { fetchAllPages } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";

import { computeStats, type Stats, type StatsRow } from "../compute";

/** Today in a time zone as YYYY-MM-DD (falls back to UTC for an unknown zone). */
export function todayIn(timeZone: string, now = new Date()): string {
  try {
    return now.toLocaleDateString("en-CA", { timeZone });
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** The reader's stats, computed from their shelf and finished reads. Empty when the read fails. */
export async function getStats(timeZone: string): Promise<Stats> {
  const supabase = await createClient();
  const linksRead = Promise.all([getBookLinks(supabase), getTags(supabase)]);
  const { data, error } = await fetchAllPages((from, to) =>
    supabase
      .from("works")
      .select(
        `id,
         work_authors(position, role, authors(name)),
         editions!editions_work_id_user_id_fkey(id, format, language, page_count, duration_minutes, created_at),
         reads(state, edition_id, rating, created_at, started_on, finished_on, stopped_on)`,
      )
      .order("id")
      .range(from, to),
  );
  if (error) console.error(`[stats] read failed: ${error.message}`);
  const [{ tagsByWork }, tags] = await linksRead;
  const tagName = new Map(tags.map((tag) => [tag.id, tag.name]));

  const rows: StatsRow[] = data.map((work) => {
    const sortedReads = [...work.reads].sort(newestReadFirst);
    const read = sortedReads[0];
    const editions = [...work.editions].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );
    const editionFor = (editionId: string | null | undefined) =>
      editions.find((e) => e.id === editionId) ?? editions[0];
    const edition = editionFor(read?.edition_id);
    const rating =
      read?.rating ??
      sortedReads.find((r) => r.rating !== null)?.rating ??
      null;
    const finishedReads = sortedReads
      .filter((r) => r.state === "finished")
      .map((r) => {
        const finishedEdition = editionFor(r.edition_id);
        return {
          startedOn: r.started_on,
          finishedOn: r.finished_on,
          format: finishedEdition?.format ?? null,
          language: finishedEdition?.language ?? null,
          pageCount: finishedEdition?.page_count ?? null,
          durationMinutes: finishedEdition?.duration_minutes ?? null,
        };
      });
    return {
      workId: work.id,
      authors: [...work.work_authors]
        .filter((credit) => credit.role === "author")
        .sort((a, b) => a.position - b.position)
        .map((credit) => credit.authors?.name)
        .filter((name): name is string => Boolean(name)),
      state: read?.state ?? null,
      startedOn: read?.started_on ?? null,
      finishedOn: read?.finished_on ?? null,
      rating,
      format: edition?.format ?? null,
      language: edition?.language ?? null,
      pageCount: edition?.page_count ?? null,
      durationMinutes: edition?.duration_minutes ?? null,
      tags: (tagsByWork.get(work.id) ?? []).flatMap((id) => {
        const name = tagName.get(id);
        return name ? [name] : [];
      }),
      finishedReads,
    };
  });
  return computeStats(rows, todayIn(timeZone));
}
