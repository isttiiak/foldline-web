import "server-only";

import { authorIds, pruneAuthors } from "@/features/books/server/authors";
import type { Supabase } from "@/features/books/server/guard";
import { cleanCustomValues, type CustomField } from "@/features/custom/schemas";
import { isLimitError } from "@/lib/limits";
import type { Json } from "@/lib/supabase/database.types";
import { chunkItems } from "@/lib/supabase/paginate";
import { uniqueNames } from "@/lib/text";

import type { Bundle } from "../schemas";

const ROWS_PER_INSERT = 1000;
const IDS_PER_READ = 100;

export type RestoredBooks = {
  workIds: string[];
  createdAuthors: string[];
  /** Ids in the file to the editions made here, to bring photos back later. */
  editions: Record<string, string>;
};

/** Which of these highlights (by their source's fingerprint) are here already. */
async function hashesHere(
  supabase: Supabase,
  books: Bundle[],
): Promise<Set<string> | null> {
  const hashes = books.flatMap((book) =>
    book.highlights.flatMap((item) => item.source_hash ?? []),
  );
  const here = new Set<string>();
  for (const batch of chunkItems(hashes, IDS_PER_READ)) {
    const { data, error } = await supabase
      .from("highlights")
      .select("source_hash")
      .in("source_hash", batch);
    if (error) return null;
    for (const row of data) if (row.source_hash) here.add(row.source_hash);
  }
  return here;
}

/**
 * Write books from an export as new rows. Every id is made here: the file's own ids
 * only connect its rows. When a step fails everything this call created is removed
 * again (no transactions over the Data API); "full" says a limit was reached.
 */
export async function insertBooks(
  supabase: Supabase,
  books: Bundle[],
  fields: CustomField[],
): Promise<RestoredBooks | "full" | null> {
  const taken = await hashesHere(supabase, books);
  if (!taken) return null;
  const authors = await authorIds(
    supabase,
    uniqueNames(books.flatMap((book) => book.credits.map((c) => c.name))),
  );
  if (!authors) return null;

  const editions: Record<string, string> = {};
  const rows = books.map((book) => {
    const work_id = crypto.randomUUID();
    const editionIds = new Map(
      book.editions.map((edition) => [edition.ref, crypto.randomUUID()]),
    );
    const readIds = new Map(
      book.reads.map((read) => [read.row.ref, crypto.randomUUID()]),
    );
    for (const [ref, id] of editionIds) editions[ref] = id;
    const edition_id = (ref: string | null) =>
      ref ? (editionIds.get(ref) ?? null) : null;

    const copies = book.copies.map((copy) => ({
      ...copy,
      id: crypto.randomUUID(),
    }));
    return {
      work: {
        ...book.work,
        id: work_id,
        custom_values: cleanCustomValues(fields, book.work.custom_values),
      },
      credits: book.credits.map(({ name, role, position }) => ({
        work_id,
        // Names were looked up with their spaces tidied, ignoring case.
        author_id: authors.ids.get(
          name.replace(/\s+/g, " ").trim().toLowerCase(),
        )!,
        role,
        position,
      })),
      editions: book.editions.map(({ ref, ...edition }) => ({
        ...edition,
        provider_ids: edition.provider_ids as Json,
        id: editionIds.get(ref)!,
        work_id,
      })),
      reads: book.reads.map(({ row: { ref, edition_ref, ...read } }) => ({
        ...read,
        id: readIds.get(ref)!,
        work_id,
        edition_id: edition_id(edition_ref),
      })),
      progress: book.reads.flatMap(({ row, progress }) =>
        progress.map((entry) => ({ ...entry, read_id: readIds.get(row.ref)! })),
      ),
      tags: book.tags.map((tag_id) => ({ work_id, tag_id })),
      shelves: book.shelves.map((shelf_id) => ({ work_id, shelf_id })),
      copies: copies.map(({ id, row: { edition_ref, ...copy } }) => ({
        ...copy,
        id,
        work_id,
        edition_id: edition_id(edition_ref),
      })),
      loans: copies.flatMap(({ id, loans }) =>
        loans.map((loan) => ({ ...loan, copy_id: id })),
      ),
      highlights: book.highlights.map(({ read_ref, ...item }) => {
        const hash = item.source_hash;
        const repeat = hash !== null && taken.has(hash);
        if (hash) taken.add(hash);
        return {
          ...item,
          source_hash: repeat ? null : hash,
          work_id,
          read_id: read_ref ? (readIds.get(read_ref) ?? null) : null,
        };
      }),
    };
  });

  const workIds = rows.map((row) => row.work.id);
  const inserts = [
    ["works", rows.map((row) => row.work)],
    ["work_authors", rows.flatMap((row) => row.credits)],
    ["editions", rows.flatMap((row) => row.editions)],
    ["reads", rows.flatMap((row) => row.reads)],
    ["progress_events", rows.flatMap((row) => row.progress)],
    ["work_tags", rows.flatMap((row) => row.tags)],
    ["shelf_items", rows.flatMap((row) => row.shelves)],
    ["copies", rows.flatMap((row) => row.copies)],
    ["loans", rows.flatMap((row) => row.loans)],
    ["highlights", rows.flatMap((row) => row.highlights)],
  ] as const;
  for (const [table, values] of inserts) {
    for (const batch of chunkItems<object>(values, ROWS_PER_INSERT)) {
      // Each table's rows are built above to match its Insert type. Naming one table
      // here spares the type checker from working through all ten.
      const { error } = await supabase
        .from(table as "works")
        .insert(batch as never);
      if (!error) continue;
      const { error: undoError } = await supabase
        .from("works")
        .delete()
        .in("id", workIds);
      if (undoError) {
        console.error(`[restore] clean-up failed: ${undoError.message}`);
      }
      await pruneAuthors(supabase, authors.created);
      if (isLimitError(error)) return "full";
      console.error(`[restore] ${table} insert failed: ${error.message}`);
      return null;
    }
  }
  return { workIds, createdAuthors: authors.created, editions };
}
