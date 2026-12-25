import "server-only";

import type { Supabase } from "@/features/books/server/guard";
import type { Json } from "@/lib/supabase/database.types";

import { type ImportPayload, importPayloadSchema } from "../schemas";
import { recordUndo } from "./undo";

/**
 * Keep what an import or a restore added in one undo entry: the first call makes it,
 * later ones add to it. Returns the entry's id (null when it could not be kept: what
 * was added stands).
 */
export async function addToImportUndo(
  supabase: Supabase,
  undoId: string | null,
  label: string,
  added: Partial<ImportPayload>,
): Promise<string | null> {
  const more = importPayloadSchema.parse({ workIds: [], ...added });
  const { data } = undoId
    ? await supabase
        .from("undo_entries")
        .select("payload")
        .eq("id", undoId)
        .eq("kind", "import")
        .maybeSingle()
    : { data: null };
  const before = importPayloadSchema.safeParse(data?.payload);
  if (!undoId || !before.success) {
    const offer = await recordUndo(supabase, "import", label, more);
    return offer?.id ?? null;
  }
  const had = before.data;
  const payload: ImportPayload = {
    workIds: [...had.workIds, ...more.workIds],
    authorIds: [...had.authorIds, ...more.authorIds],
    tagIds: [...had.tagIds, ...more.tagIds],
    shelfIds: [...had.shelfIds, ...more.shelfIds],
    statusIds: [...had.statusIds, ...more.statusIds],
    fieldIds: [...had.fieldIds, ...more.fieldIds],
    goalIds: [...had.goalIds, ...more.goalIds],
    ruleIds: [...had.ruleIds, ...more.ruleIds],
    profile: { ...had.profile, ...more.profile },
  };
  const { error } = await supabase
    .from("undo_entries")
    .update({ payload: payload as unknown as Json })
    .eq("id", undoId);
  if (error) console.error(`[undo] import entry failed: ${error.message}`);
  return undoId;
}
