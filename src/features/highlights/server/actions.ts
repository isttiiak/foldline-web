"use server";

import { refreshLibrary, signedInClient } from "@/features/books/server/guard";
import { RATE_LIMITS } from "@/features/rate-limit/policies";
import { type ActionResult, invalidFields } from "@/lib/action-result";
import { isLimitError } from "@/lib/limits";

import {
  highlightCreateSchema,
  highlightFavouriteSchema,
  highlightIdSchema,
  highlightUpdateSchema,
} from "../schemas";

export type HighlightActionResult = ActionResult<
  { status: "saved"; id?: string },
  "notReady" | "tooMany"
>;

const rateLimited = { status: "error", reason: "rateLimited" } as const;
const generic = { status: "error", reason: "generic" } as const;
const notReady = { status: "error", reason: "notReady" } as const;

function failed(what: string, error: { code?: string; message: string }) {
  if (error.code === "PGRST205") return notReady;
  if (isLimitError(error))
    return { status: "error", reason: "tooMany" } as const;
  console.error(`[highlights] ${what} failed: ${error.message}`);
  return generic;
}

/** Add a quote, personal note or bookmark on one of the reader's books. */
export async function createHighlightAction(
  input: unknown,
): Promise<HighlightActionResult> {
  const parsed = highlightCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      reason: "invalid",
      fields: invalidFields(parsed.error),
    };
  }
  const session = await signedInClient(RATE_LIMITS.bookEdit);
  if (!session) return rateLimited;

  const { workId, readId, highlight } = parsed.data;
  const { data, error } = await session.supabase
    .from("highlights")
    .insert({
      work_id: workId,
      read_id: readId ?? null,
      kind: highlight.kind,
      text: highlight.text,
      note: highlight.note,
      location: highlight.location,
      tags: highlight.tags,
      favourite: highlight.favourite,
      source: "manual",
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23503" || error.code === "23514") {
      return { status: "error", reason: "invalid" };
    }
    return failed("create", error);
  }
  refreshLibrary();
  return { status: "saved", id: data.id };
}

/** Edit an existing highlight or note. */
export async function updateHighlightAction(
  input: unknown,
): Promise<HighlightActionResult> {
  const parsed = highlightUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      reason: "invalid",
      fields: invalidFields(parsed.error),
    };
  }
  const session = await signedInClient(RATE_LIMITS.bookEdit);
  if (!session) return rateLimited;

  const { highlightId, highlight } = parsed.data;
  const { data, error } = await session.supabase
    .from("highlights")
    .update({
      kind: highlight.kind,
      text: highlight.text,
      note: highlight.note,
      location: highlight.location,
      tags: highlight.tags,
      favourite: highlight.favourite,
    })
    .eq("id", highlightId)
    .select("id");
  if (error) {
    if (error.code === "23514") return { status: "error", reason: "invalid" };
    return failed("update", error);
  }
  if (!data.length) return generic;
  refreshLibrary();
  return { status: "saved", id: highlightId };
}

/** Toggle whether a highlight is marked as a favourite. */
export async function toggleHighlightFavouriteAction(
  input: unknown,
): Promise<HighlightActionResult> {
  const parsed = highlightFavouriteSchema.safeParse(input);
  if (!parsed.success) return { status: "error", reason: "invalid" };
  const session = await signedInClient(RATE_LIMITS.bookEdit);
  if (!session) return rateLimited;

  const { data, error } = await session.supabase
    .from("highlights")
    .update({ favourite: parsed.data.favourite })
    .eq("id", parsed.data.highlightId)
    .select("id");
  if (error) return failed("favourite", error);
  if (!data.length) return generic;
  refreshLibrary();
  return { status: "saved", id: parsed.data.highlightId };
}

/** Delete a highlight or note permanently. */
export async function deleteHighlightAction(
  input: unknown,
): Promise<HighlightActionResult> {
  const parsed = highlightIdSchema.safeParse(input);
  if (!parsed.success) return { status: "error", reason: "invalid" };
  const session = await signedInClient(RATE_LIMITS.bookEdit);
  if (!session) return rateLimited;

  const { error } = await session.supabase
    .from("highlights")
    .delete()
    .eq("id", parsed.data.highlightId);
  if (error) return failed("delete", error);
  refreshLibrary();
  return { status: "saved" };
}
