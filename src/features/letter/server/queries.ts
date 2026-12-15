import "server-only";

import { getAllHighlights } from "@/features/highlights/server/queries";
import { todayIn } from "@/features/stats/server/queries";
import { fetchAllPages } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";

import {
  computeYearLetter,
  type LetterBookInput,
  type YearLetter,
} from "../compute";

/**
 * Load all reading history and highlights for the private year-end letter.
 * Highlights fail soft if migration 0014 is not yet applied.
 */
export async function getYearLetter(
  year: number,
  timeZone: string,
): Promise<YearLetter> {
  const supabase = await createClient();
  const currentYear = Number(todayIn(timeZone).slice(0, 4));

  const [worksRes, highlights] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase
        .from("works")
        .select(
          `id,
           title,
           work_authors(position, role, authors(name)),
           editions!editions_work_id_user_id_fkey(id, format, language, page_count, duration_minutes, created_at),
           reads(state, edition_id, finished_on, rating, reflection)`,
        )
        .order("id")
        .range(from, to),
    ),
    getAllHighlights(),
  ]);

  if (worksRes.error) {
    console.error(`[letter] works read failed: ${worksRes.error.message}`);
  }

  const books: LetterBookInput[] = worksRes.data.map((work) => {
    const editions = [...work.editions].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );
    const editionFor = (editionId: string | null) =>
      editions.find((e) => e.id === editionId) ?? editions[0];

    return {
      workId: work.id,
      title: work.title,
      authors: [...work.work_authors]
        .filter((c) => c.role === "author")
        .sort((a, b) => a.position - b.position)
        .map((c) => c.authors?.name)
        .filter((n): n is string => Boolean(n)),
      reads: work.reads.map((read) => {
        const edition = editionFor(read.edition_id);
        return {
          state: read.state,
          finishedOn: read.finished_on,
          rating: read.rating,
          reflection: read.reflection,
          format: edition?.format ?? null,
          language: edition?.language ?? null,
          pageCount: edition?.page_count ?? null,
          durationMinutes: edition?.duration_minutes ?? null,
        };
      }),
    };
  });

  return computeYearLetter(
    {
      books,
      highlights: highlights.map((h) => ({
        id: h.id,
        workId: h.workId,
        bookTitle: h.bookTitle,
        authors: h.authors,
        text: h.text,
        note: h.note,
        location: h.location,
        favourite: h.favourite,
        createdAt: h.createdAt,
      })),
      currentYear,
    },
    year,
  );
}
