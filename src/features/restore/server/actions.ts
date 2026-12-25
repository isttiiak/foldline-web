"use server";

import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { coverFile, uploadCover } from "@/features/books/server/covers";
import {
  refreshLibrary,
  signedInClient,
  type Supabase,
} from "@/features/books/server/guard";
import { getCustomFields } from "@/features/custom/server/queries";
import { uploadAvatarAction } from "@/features/profile/server/actions";
import { RATE_LIMITS } from "@/features/rate-limit/policies";
import type { ImportPayload } from "@/features/undo/schemas";
import { addToImportUndo } from "@/features/undo/server/import-undo";
import type { ActionResult } from "@/lib/action-result";
import { chunkItems } from "@/lib/supabase/paginate";

import type { IdMap } from "../bundles";
import {
  type Bundle,
  extrasSchema,
  restoreBooksSchema,
  setupSchema,
} from "../schemas";
import { restoreExtras } from "./extras";
import { insertBooks } from "./insert";
import { restoreSetup } from "./setup";

const invalid = { status: "error", reason: "invalid" } as const;
const generic = { status: "error", reason: "generic" } as const;
const rateLimited = { status: "error", reason: "rateLimited" } as const;
const tooMany = { status: "error", reason: "tooMany" } as const;

/** Keep what was added in this restore's undo entry (made with the first thing added). */
async function remember(
  supabase: Supabase,
  undoId: string | null,
  added: Partial<ImportPayload>,
): Promise<string | null> {
  const nothing = Object.values(added).every(
    (value) => Object.keys(value).length === 0,
  );
  if (nothing) return undoId;
  const t = await getTranslations("Restore");
  return addToImportUndo(supabase, undoId, t("undoLabel"), added);
}

export type RestoreSetupResult =
  | {
      status: "saved";
      ids: IdMap;
      undoId: string | null;
      /** It stopped part way; what came back can still be undone. */
      problem: "generic" | "tooMany" | null;
    }
  | { status: "error"; reason: "invalid" | "rateLimited" };

/** First: tags, shelves, own statuses and own fields. */
export async function restoreSetupAction(
  input: unknown,
): Promise<RestoreSetupResult> {
  const parsed = setupSchema.safeParse(input);
  if (!parsed.success) return invalid;
  const session = await signedInClient(RATE_LIMITS.restoreLibrary);
  if (!session) return rateLimited;
  const { supabase } = session;
  const { undoId: before, ...setup } = parsed.data;
  const { ids, created, problem } = await restoreSetup(supabase, setup);
  const undoId = await remember(supabase, before, created);
  refreshLibrary();
  return { status: "saved", ids, undoId, problem };
}

export type RestoreBooksResult = ActionResult<
  {
    status: "restored";
    added: number;
    /** Already on the shelf (same ISBN-13): left as they were. */
    alreadyThere: number;
    editions: IdMap;
    undoId: string | null;
  },
  "tooMany"
>;

const isbnsOf = (book: Bundle) =>
  book.editions.flatMap((edition) => edition.isbn_13 ?? []);

/** Then the books, one request at a time. Rules do not run: this is not new reading. */
export async function restoreBooksAction(
  input: unknown,
): Promise<RestoreBooksResult> {
  const parsed = restoreBooksSchema.safeParse(input);
  if (!parsed.success) return invalid;
  const session = await signedInClient(RATE_LIMITS.restoreLibrary);
  if (!session) return rateLimited;
  const { supabase } = session;
  const { undoId } = parsed.data;

  // An ISBN-13 is unique on a shelf: books already there (or twice here) stay out.
  const taken = new Set<string>();
  for (const batch of chunkItems(parsed.data.books.flatMap(isbnsOf), 100)) {
    const { data, error } = await supabase
      .from("editions")
      .select("isbn_13")
      .in("isbn_13", batch);
    if (error) return generic;
    for (const row of data) if (row.isbn_13) taken.add(row.isbn_13);
  }
  const books = parsed.data.books.filter((book) => {
    const isbns = isbnsOf(book);
    if (new Set(isbns).size < isbns.length) return false;
    if (isbns.some((isbn) => taken.has(isbn))) return false;
    for (const isbn of isbns) taken.add(isbn);
    return true;
  });
  const alreadyThere = parsed.data.books.length - books.length;
  if (books.length === 0) {
    return { status: "restored", added: 0, alreadyThere, editions: {}, undoId };
  }

  const inserted = await insertBooks(supabase, books, await getCustomFields());
  if (inserted === "full") return tooMany;
  if (!inserted) return generic;
  const nextUndo = await remember(supabase, undoId, {
    workIds: inserted.workIds,
    authorIds: inserted.createdAuthors,
  });
  refreshLibrary();
  return {
    status: "restored",
    added: inserted.workIds.length,
    alreadyThere,
    editions: inserted.editions,
    undoId: nextUndo,
  };
}

export type RestoreExtrasResult =
  | {
      status: "saved";
      undoId: string | null;
      problem: "generic" | "tooMany" | null;
    }
  | { status: "error"; reason: "invalid" | "rateLimited" };

/** Last: goals, rules and empty profile details. */
export async function restoreExtrasAction(
  input: unknown,
): Promise<RestoreExtrasResult> {
  const parsed = extrasSchema.safeParse(input);
  if (!parsed.success) return invalid;
  const session = await signedInClient(RATE_LIMITS.restoreLibrary);
  if (!session) return rateLimited;
  const { supabase, user } = session;
  const { undoId, ...extras } = parsed.data;
  const { created, problem } = await restoreExtras(supabase, user.id, extras);
  const nextUndo = await remember(supabase, undoId, created);
  refreshLibrary();
  return { status: "saved", undoId: nextUndo, problem };
}

export type RestorePhotoResult = ActionResult<{
  status: "saved" | "kept";
}>;

/** Put one cover photo back. An edition that has a photo by now keeps it. */
export async function restoreCoverAction(
  formData: FormData,
): Promise<RestorePhotoResult> {
  const session = await signedInClient(RATE_LIMITS.restorePhotos);
  if (!session) return rateLimited;
  const id = z.uuid().safeParse(formData.get("editionId"));
  const file = await coverFile(formData);
  if (!id.success || !file || file === "invalid") return invalid;
  const { supabase, user } = session;
  const { data: edition } = await supabase
    .from("editions")
    .select("id, cover_storage_path")
    .eq("id", id.data)
    .maybeSingle();
  if (!edition) return generic;
  if (edition.cover_storage_path) return { status: "kept" };
  const path = await uploadCover(supabase, user.id, edition.id, file);
  return path ? { status: "saved" } : generic;
}

/** Put the profile photo back, unless the reader has one here. */
export async function restoreAvatarAction(
  formData: FormData,
): Promise<RestorePhotoResult> {
  const session = await signedInClient(RATE_LIMITS.restorePhotos);
  if (!session) return rateLimited;
  const { data, error } = await session.supabase
    .from("profiles")
    .select("avatar_path")
    .eq("id", session.user.id)
    .maybeSingle();
  if (error || !data) return generic;
  if (data.avatar_path) return { status: "kept" };
  const saved = await uploadAvatarAction({ status: "idle" }, formData);
  if (saved.status === "saved") return { status: "saved" };
  return saved.status === "error" && saved.reason === "rateLimited"
    ? rateLimited
    : generic;
}
