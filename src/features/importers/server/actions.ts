"use server";

import { after } from "next/server";
import { getTranslations } from "next-intl/server";

import { runRules } from "@/features/automation/server/engine";
import { refreshLibrary, signedInClient } from "@/features/books/server/guard";
import { getShelfKeys } from "@/features/books/server/queries";
import { enrichEdition } from "@/features/metadata/server/enrich";
import { RATE_LIMITS } from "@/features/rate-limit/policies";
import { importPayloadSchema } from "@/features/undo/schemas";
import { recordUndo } from "@/features/undo/server/undo";
import type { ActionResult } from "@/lib/action-result";

import {
  importBatchSchema,
  IMPORT_SOURCES,
  type ImportSource,
} from "../schemas";
import { insertBatch } from "./insert";

/** Catalogue lookups per batch: the rest keep their designed covers until refreshed. */
const ENRICH_PER_BATCH = 10;

export type ImportKeys = { isbns: string[]; keys: string[] };

/** What is already on the shelf, so the preview can tell new books from repeats. */
export async function getImportKeysAction(): Promise<ImportKeys> {
  const session = await signedInClient(RATE_LIMITS.importBooks);
  if (!session) return { isbns: [], keys: [] };
  return getShelfKeys(session.supabase);
}

export type ImportBatchResult = ActionResult<
  {
    status: "imported";
    added: number;
    /** Already on the shelf (same ISBN-13): left as they were. */
    alreadyThere: number;
    undoId: string | null;
  },
  "tooMany"
>;

/**
 * Add one batch of books from a Goodreads or StoryGraph export. Every batch of
 * an import adds itself to one undo entry, so "Undo import" removes them all.
 */
export async function importBooksAction(
  input: unknown,
  source: unknown,
): Promise<ImportBatchResult> {
  const parsed = importBatchSchema.safeParse(input);
  if (!parsed.success || !IMPORT_SOURCES.includes(source as ImportSource)) {
    return { status: "error", reason: "invalid" };
  }
  const session = await signedInClient(RATE_LIMITS.importBooks);
  if (!session) return { status: "error", reason: "rateLimited" };
  const { supabase } = session;
  const t = await getTranslations("Import");

  // An ISBN-13 is unique on a shelf: books already there (or twice in the batch) stay out.
  const wanted = parsed.data.books.flatMap((book) =>
    book.isbn13 ? [book.isbn13] : [],
  );
  const taken = new Set<string>();
  if (wanted.length > 0) {
    const { data, error } = await supabase
      .from("editions")
      .select("isbn_13")
      .in("isbn_13", wanted);
    if (error) return { status: "error", reason: "generic" };
    for (const edition of data) if (edition.isbn_13) taken.add(edition.isbn_13);
  }
  const books = parsed.data.books.filter((book) => {
    if (!book.isbn13) return true;
    if (taken.has(book.isbn13)) return false;
    taken.add(book.isbn13);
    return true;
  });
  const alreadyThere = parsed.data.books.length - books.length;
  if (books.length === 0) {
    return {
      status: "imported",
      added: 0,
      alreadyThere,
      undoId: parsed.data.undoId,
    };
  }

  const inserted = await insertBatch(supabase, books);
  if (inserted === "full") return { status: "error", reason: "tooMany" };
  if (!inserted) return { status: "error", reason: "generic" };

  // One undo entry for the whole import: the first batch makes it, later ones add to it.
  let undoId = parsed.data.undoId;
  const added = {
    workIds: inserted.workIds,
    authorIds: inserted.createdAuthors,
    tagIds: inserted.createdTags,
  };
  const existing = undoId
    ? await supabase
        .from("undo_entries")
        .select("payload")
        .eq("id", undoId)
        .eq("kind", "import")
        .maybeSingle()
    : null;
  const before = existing?.data
    ? importPayloadSchema.safeParse(existing.data.payload)
    : null;
  if (undoId && before?.success) {
    await supabase
      .from("undo_entries")
      .update({
        payload: {
          workIds: [...before.data.workIds, ...added.workIds],
          authorIds: [...before.data.authorIds, ...added.authorIds],
          tagIds: [...before.data.tagIds, ...added.tagIds],
        },
      })
      .eq("id", undoId);
  } else {
    const offer = await recordUndo(
      supabase,
      "import",
      t("undoLabel", { source: t(`sources.${source as ImportSource}`) }),
      added,
    );
    undoId = offer?.id ?? null;
  }

  // Undoing the import removes its books, and with them whatever rules added.
  await runRules(supabase, {
    trigger: "book_added",
    workIds: inserted.workIds,
  });

  // Fill gaps (covers, descriptions) from the catalogues after replying.
  const toEnrich = inserted.editionsWithIsbn.slice(0, ENRICH_PER_BATCH);
  if (toEnrich.length > 0) {
    after(async () => {
      for (const editionId of toEnrich) {
        const enriched = await enrichEdition(editionId);
        if (!enriched.ok && enriched.reason === "error") {
          console.error("[import] background enrichment failed");
        }
      }
    });
  }

  refreshLibrary();
  return {
    status: "imported",
    added: inserted.workIds.length,
    alreadyThere,
    undoId,
  };
}
