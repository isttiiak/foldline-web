import "server-only";

import { fetchAllPages } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";

import { buildRhythm, rhythmYears, tallyDays, type Rhythm } from "../compute";

/** A timestamp as the reader's local date (YYYY-MM-DD). */
function localDate(timeZone: string) {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-CA", { timeZone });
  } catch {
    format = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" });
  }
  return (timestamp: string) => format.format(new Date(timestamp));
}

export type RhythmView = { rhythm: Rhythm; years: number[] };

/**
 * The reader's rhythm for one year: every progress entry, and every day a read
 * started, finished or was set down, counted on the reader's local calendar.
 */
export async function getRhythm(
  year: number,
  timeZone: string,
  today: string,
): Promise<RhythmView> {
  const supabase = await createClient();
  const toLocal = localDate(timeZone);
  const thisYear = Number(today.slice(0, 4));

  // A day either side covers any time zone; dates outside the year are ignored.
  const from = `${year - 1}-12-31T00:00:00Z`;
  const to = `${year + 1}-01-02T00:00:00Z`;

  const [entries, reads, firstEvent] = await Promise.all([
    fetchAllPages((first, last) =>
      supabase
        .from("progress_events")
        .select("occurred_at")
        .gte("occurred_at", from)
        .lt("occurred_at", to)
        .order("occurred_at")
        .order("id")
        .range(first, last),
    ),
    fetchAllPages((first, last) =>
      supabase
        .from("reads")
        .select("started_on, finished_on, stopped_on")
        .order("id")
        .range(first, last),
    ),
    supabase
      .from("progress_events")
      .select("occurred_at")
      .order("occurred_at")
      .limit(1)
      .maybeSingle(),
  ]);
  if (entries.error) {
    console.error(`[rhythm] progress read failed: ${entries.error.message}`);
  }
  if (reads.error) {
    console.error(`[rhythm] reads read failed: ${reads.error.message}`);
  }

  const dates = entries.data.map((row) => toLocal(row.occurred_at));
  let firstYear: number | null = firstEvent.data
    ? Number(toLocal(firstEvent.data.occurred_at).slice(0, 4))
    : null;
  for (const read of reads.data) {
    for (const date of [read.started_on, read.finished_on, read.stopped_on]) {
      if (!date) continue;
      dates.push(date);
      const y = Number(date.slice(0, 4));
      if (firstYear === null || y < firstYear) firstYear = y;
    }
  }

  return {
    rhythm: buildRhythm(tallyDays(dates), year, today),
    years: rhythmYears(firstYear, thisYear),
  };
}
