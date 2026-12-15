import "server-only";

import { fetchAllPages } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";

import type { HighlightKind } from "../schemas";

export type BookHighlight = {
  id: string;
  workId: string;
  readId: string | null;
  kind: HighlightKind;
  text: string | null;
  note: string | null;
  location: string | null;
  tags: string[];
  favourite: boolean;
  source: string;
  createdAt: string;
  updatedAt: string;
};

export type HubHighlight = BookHighlight & {
  bookTitle: string;
  bookTitleRomanized: string | null;
  authors: string[];
};

/**
 * Highlights for one book, newest first. Fails soft if migration 0014 is not
 * yet applied so the book page still renders.
 */
export async function getBookHighlights(
  workId: string,
): Promise<BookHighlight[]> {
  const supabase = await createClient();
  const { data, error } = await fetchAllPages((from, to) =>
    supabase
      .from("highlights")
      .select(
        "id, work_id, read_id, kind, text, note, location, tags, favourite, source, created_at, updated_at",
      )
      .eq("work_id", workId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
  );
  if (error) {
    if (error.code !== "PGRST205") {
      console.error(`[highlights] book read failed: ${error.message}`);
    }
    return [];
  }
  return data.map((row) => ({
    id: row.id,
    workId: row.work_id,
    readId: row.read_id,
    kind: row.kind,
    text: row.text,
    note: row.note,
    location: row.location,
    tags: row.tags ?? [],
    favourite: row.favourite,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/**
 * Every highlight in the reader's library, paired with its book title and
 * authors. Fails soft if migration 0014 is not yet applied.
 */
export async function getAllHighlights(): Promise<HubHighlight[]> {
  const supabase = await createClient();
  const [highlightsRes, worksRes] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase
        .from("highlights")
        .select(
          "id, work_id, read_id, kind, text, note, location, tags, favourite, source, created_at, updated_at",
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    ),
    fetchAllPages((from, to) =>
      supabase
        .from("works")
        .select(
          "id, title, title_romanized, work_authors(position, role, authors(name))",
        )
        .order("id")
        .range(from, to),
    ),
  ]);

  if (highlightsRes.error) {
    if (highlightsRes.error.code !== "PGRST205") {
      console.error(
        `[highlights] hub read failed: ${highlightsRes.error.message}`,
      );
    }
    return [];
  }
  if (worksRes.error) {
    console.error(`[highlights] works read failed: ${worksRes.error.message}`);
  }

  const books = new Map(
    worksRes.data.map((work) => [
      work.id,
      {
        title: work.title,
        titleRomanized: work.title_romanized,
        authors: [...work.work_authors]
          .filter((credit) => credit.role === "author")
          .sort((a, b) => a.position - b.position)
          .map((credit) => credit.authors?.name)
          .filter((name): name is string => Boolean(name)),
      },
    ]),
  );

  return highlightsRes.data.flatMap((row) => {
    const book = books.get(row.work_id);
    if (!book) return [];
    return [
      {
        id: row.id,
        workId: row.work_id,
        readId: row.read_id,
        kind: row.kind,
        text: row.text,
        note: row.note,
        location: row.location,
        tags: row.tags ?? [],
        favourite: row.favourite,
        source: row.source,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        bookTitle: book.title,
        bookTitleRomanized: book.titleRomanized,
        authors: book.authors,
      },
    ];
  });
}
