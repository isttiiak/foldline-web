import "server-only";

import { pruneAuthors } from "@/features/books/server/authors";
import { removeCoverFiles } from "@/features/books/server/covers";
import type { Supabase } from "@/features/books/server/guard";
import { settingsObject } from "@/features/profile/server/settings";
import { MAX_UNDO_ENTRIES } from "@/lib/limits";
import type { Database, Json } from "@/lib/supabase/database.types";
import { chunkItems, fetchAllPages } from "@/lib/supabase/paginate";

import {
  type BulkPayload,
  coverPathsIn,
  type ImportPayload,
  type MergeEditionsPayload,
  type MergeWorksPayload,
  PAYLOAD_SCHEMAS,
  type UndoKind,
  type UndoOffer,
  type UndoPayload,
} from "../schemas";

type Tables = Database["public"]["Tables"];

export type { UndoOffer } from "../schemas";

const SNAPSHOT = "id, kind, payload";

/**
 * Forget snapshots older than a day, and the oldest ones when there is no room for
 * one more, with the cover files only they still held. Runs on each new snapshot,
 * so no cron job is needed.
 */
async function sweepOld(supabase: Supabase): Promise<void> {
  await forget(
    supabase,
    await supabase
      .from("undo_entries")
      .select(SNAPSHOT)
      .lt("expires_at", new Date().toISOString())
      .limit(MAX_UNDO_ENTRIES),
  );
  await forget(
    supabase,
    await supabase
      .from("undo_entries")
      .select(SNAPSHOT)
      .order("created_at", { ascending: false })
      .order("id")
      .range(MAX_UNDO_ENTRIES - 1, 2 * MAX_UNDO_ENTRIES),
  );
}

async function forget(
  supabase: Supabase,
  {
    data,
    error,
  }: {
    data: { id: string; kind: string; payload: Json }[] | null;
    error: unknown;
  },
): Promise<void> {
  if (error || !data?.length) return;
  await removeCoverFiles(
    supabase,
    data.flatMap((entry) => coverPathsIn(entry.kind, entry.payload)),
  );
  await supabase
    .from("undo_entries")
    .delete()
    .in(
      "id",
      data.map((entry) => entry.id),
    );
}

/** Keep a snapshot of a change for a day. Null when it could not be saved (the change stands). */
export async function recordUndo<K extends UndoKind>(
  supabase: Supabase,
  kind: K,
  label: string,
  payload: UndoPayload[K],
): Promise<UndoOffer | null> {
  await sweepOld(supabase);
  const { data, error } = await supabase
    .from("undo_entries")
    .insert({
      kind,
      label: label.slice(0, 200),
      // Rows read from the database, so they are plain JSON.
      payload: payload as unknown as Json,
    })
    .select("id")
    .single();
  if (error) {
    console.error(`[undo] snapshot failed: ${error.message}`);
    return null;
  }
  return { id: data.id, label };
}

/** Each step of an undo, stopping at the first failure. */
async function steps(
  ...run: (() => PromiseLike<{ error: { message: string } | null }>)[]
): Promise<boolean> {
  for (const step of run) {
    const { error } = await step();
    if (error) {
      console.error(`[undo] step failed: ${error.message}`);
      return false;
    }
  }
  return true;
}

const IN_CHUNK_SIZE = 100;
const OR_CHUNK_SIZE = 25;

const none = () => Promise.resolve({ error: null });

async function forEachChunk<T>(
  items: readonly T[],
  size: number,
  run: (batch: T[]) => PromiseLike<{ error: { message: string } | null }>,
): Promise<{ error: { message: string } | null }> {
  for (const batch of chunkItems(items, size)) {
    const res = await run(batch);
    if (res.error) return res;
  }
  return { error: null };
}

async function undoBulk(supabase: Supabase, p: BulkPayload): Promise<boolean> {
  for (const read of p.reads) {
    const { id, ...before } = read;
    const ok = await steps(() =>
      supabase.from("reads").update(before).eq("id", id),
    );
    if (!ok) return false;
  }
  const pairs = <T extends { work_id: string }>(
    rows: T[],
    other: keyof T & string,
  ) =>
    rows.map(
      (row) => `and(work_id.eq.${row.work_id},${other}.eq.${row[other]})`,
    );

  return steps(
    () =>
      forEachChunk(p.createdReads, IN_CHUNK_SIZE, (ids) =>
        supabase.from("reads").delete().in("id", ids),
      ),
    () =>
      forEachChunk(p.addedTags, OR_CHUNK_SIZE, (batch) =>
        supabase
          .from("work_tags")
          .delete()
          .or(pairs(batch, "tag_id").join(",")),
      ),
    () =>
      forEachChunk(p.createdTags, IN_CHUNK_SIZE, (ids) =>
        supabase.from("tags").delete().in("id", ids),
      ),
    () =>
      p.removedTags.length
        ? supabase
            .from("work_tags")
            .upsert(p.removedTags, { ignoreDuplicates: true })
        : none(),
    () =>
      forEachChunk(p.addedShelfItems, OR_CHUNK_SIZE, (batch) =>
        supabase
          .from("shelf_items")
          .delete()
          .or(pairs(batch, "shelf_id").join(",")),
      ),
    () =>
      p.removedShelfItems.length
        ? supabase
            .from("shelf_items")
            .upsert(p.removedShelfItems, { ignoreDuplicates: true })
        : none(),
  );
}

async function undoMergeWorks(
  supabase: Supabase,
  p: MergeWorksPayload,
): Promise<boolean> {
  const dropId = p.work.id;
  return steps(
    () =>
      // Upserts throughout: a merge that failed half way is put back the same way.
      supabase
        .from("works")
        .upsert(p.work as unknown as Tables["works"]["Insert"], {
          ignoreDuplicates: true,
        }),
    () =>
      p.credits.length
        ? supabase.from("work_authors").upsert(
            p.credits.map((c) => ({ ...c, work_id: dropId })),
            { onConflict: "work_id,author_id,role", ignoreDuplicates: true },
          )
        : none(),
    // Moving an edition back carries its reads and copies with it (on update cascade).
    () =>
      forEachChunk(p.editionIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("editions").update({ work_id: dropId }).in("id", ids),
      ),
    () =>
      forEachChunk(p.readIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("reads").update({ work_id: dropId }).in("id", ids),
      ),
    () =>
      forEachChunk(p.copyIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("copies").update({ work_id: dropId }).in("id", ids),
      ),
    () =>
      p.highlightIds.length
        ? forEachChunk(p.highlightIds, IN_CHUNK_SIZE, (ids) =>
            supabase
              .from("highlights")
              .update({ work_id: dropId })
              .in("id", ids),
          )
        : none(),
    () =>
      p.tags.length
        ? supabase.from("work_tags").upsert(
            p.tags.map((tag_id) => ({ work_id: dropId, tag_id })),
            { ignoreDuplicates: true },
          )
        : none(),
    () =>
      p.shelves.length
        ? supabase.from("shelf_items").upsert(
            p.shelves.map((shelf_id) => ({ work_id: dropId, shelf_id })),
            { ignoreDuplicates: true },
          )
        : none(),
    () =>
      forEachChunk(p.addedTags, IN_CHUNK_SIZE, (ids) =>
        supabase
          .from("work_tags")
          .delete()
          .eq("work_id", p.keepId)
          .in("tag_id", ids),
      ),
    () =>
      forEachChunk(p.addedShelves, IN_CHUNK_SIZE, (ids) =>
        supabase
          .from("shelf_items")
          .delete()
          .eq("work_id", p.keepId)
          .in("shelf_id", ids),
      ),
    ...p.addedCredits.map(
      (c) => () =>
        supabase
          .from("work_authors")
          .delete()
          .eq("work_id", p.keepId)
          .eq("author_id", c.author_id)
          .eq("role", c.role),
    ),
    () =>
      Object.keys(p.keepBefore).length
        ? supabase
            .from("works")
            .update(p.keepBefore as Tables["works"]["Update"])
            .eq("id", p.keepId)
        : none(),
  );
}

async function undoMergeEditions(
  supabase: Supabase,
  p: MergeEditionsPayload,
): Promise<boolean> {
  const dropId = p.edition.id;
  return steps(
    // First give back what the kept edition took (an ISBN must be free again).
    () =>
      Object.keys(p.keepBefore).length
        ? supabase
            .from("editions")
            .update(p.keepBefore as Tables["editions"]["Update"])
            .eq("id", p.keepId)
        : none(),
    () =>
      supabase
        .from("editions")
        .upsert(p.edition as unknown as Tables["editions"]["Insert"], {
          ignoreDuplicates: true,
        }),
    () =>
      forEachChunk(p.readIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("reads").update({ edition_id: dropId }).in("id", ids),
      ),
    () =>
      forEachChunk(p.copyIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("copies").update({ edition_id: dropId }).in("id", ids),
      ),
  );
}

/** The ids among these that `inUse` finds nothing for. */
async function unused(
  ids: string[],
  inUse: (batch: string[]) => Promise<(string | null)[] | null>,
): Promise<string[]> {
  const used = new Set<string | null>();
  for (const batch of chunkItems(ids, IN_CHUNK_SIZE)) {
    const found = await inUse(batch);
    // Not knowing means keeping.
    if (!found) return [];
    for (const id of found) used.add(id);
  }
  return ids.filter((id) => !used.has(id));
}

/** Empty the profile details a restore filled, unless the reader changed them since. */
async function undoProfile(
  supabase: Supabase,
  filled: ImportPayload["profile"],
): Promise<void> {
  if (Object.keys(filled).length === 0) return;
  const { data: row } = await supabase
    .from("profiles")
    .select("id, bio, preferred_formats, favourite_genres, settings")
    .maybeSingle();
  if (!row) return;
  const settings = { ...settingsObject(row.settings) };
  const same = (name: string, now: unknown) =>
    name in filled && JSON.stringify(filled[name]) === JSON.stringify(now);
  if (same("rating_scale", settings.rating_scale)) delete settings.rating_scale;
  const { error } = await supabase
    .from("profiles")
    .update({
      settings,
      ...(same("bio", row.bio) && { bio: null }),
      ...(same("preferred_formats", row.preferred_formats) && {
        preferred_formats: [],
      }),
      ...(same("favourite_genres", row.favourite_genres) && {
        favourite_genres: [],
      }),
    })
    .eq("id", row.id);
  if (error) console.error(`[undo] profile failed: ${error.message}`);
}

async function undoImport(
  supabase: Supabase,
  p: ImportPayload,
): Promise<boolean> {
  // Cover photos added since are files of their own: they do not go with the books.
  const covers: (string | null)[] = [];
  for (const batch of chunkItems(p.workIds, IN_CHUNK_SIZE)) {
    const { data, error } = await supabase
      .from("editions")
      .select("cover_storage_path")
      .in("work_id", batch)
      .not("cover_storage_path", "is", null);
    if (error) return false;
    covers.push(...data.map((row) => row.cover_storage_path));
  }
  const deleted = await steps(
    () =>
      forEachChunk(p.ruleIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("automation_rules").delete().in("id", ids),
      ),
    () =>
      forEachChunk(p.goalIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("reading_goals").delete().in("id", ids),
      ),
    () =>
      forEachChunk(p.workIds, IN_CHUNK_SIZE, (ids) =>
        supabase.from("works").delete().in("id", ids),
      ),
  );
  if (!deleted) return false;
  for (const batch of chunkItems(covers, IN_CHUNK_SIZE)) {
    await removeCoverFiles(supabase, batch);
  }
  await pruneAuthors(supabase, p.authorIds);

  // What the import created and nothing else uses any more.
  const tags = await unused(p.tagIds, async (batch) => {
    const { data } = await supabase
      .from("work_tags")
      .select("tag_id")
      .in("tag_id", batch);
    return data && data.map((row) => row.tag_id);
  });
  const shelves = await unused(p.shelfIds, async (batch) => {
    const { data } = await supabase
      .from("shelf_items")
      .select("shelf_id")
      .in("shelf_id", batch);
    return data && data.map((row) => row.shelf_id);
  });
  const statuses = await unused(p.statusIds, async (batch) => {
    const { data } = await supabase
      .from("reads")
      .select("custom_status_id")
      .in("custom_status_id", batch);
    return data && data.map((row) => row.custom_status_id);
  });
  const fields = await unused(p.fieldIds, async () => {
    const { data, error } = await fetchAllPages((from, to) =>
      supabase
        .from("works")
        .select("custom_values")
        .order("id")
        .range(from, to),
    );
    return error
      ? null
      : data.flatMap((row) => Object.keys(settingsObject(row.custom_values)));
  });
  await steps(
    () =>
      forEachChunk(tags, IN_CHUNK_SIZE, (ids) =>
        supabase.from("tags").delete().in("id", ids),
      ),
    () =>
      forEachChunk(shelves, IN_CHUNK_SIZE, (ids) =>
        supabase.from("shelves").delete().in("id", ids),
      ),
    () =>
      forEachChunk(statuses, IN_CHUNK_SIZE, (ids) =>
        supabase.from("custom_statuses").delete().in("id", ids),
      ),
    () =>
      forEachChunk(fields, IN_CHUNK_SIZE, (ids) =>
        supabase.from("custom_fields").delete().in("id", ids),
      ),
  );
  await undoProfile(supabase, p.profile);
  return true;
}

/**
 * Put a change back as it was and forget the snapshot. False when the snapshot
 * is gone, expired or could not be replayed. Keeps the snapshot on replay
 * failure so the reader can retry.
 */
export async function replayUndo(
  supabase: Supabase,
  id: string,
): Promise<boolean> {
  const { data: entry } = await supabase
    .from("undo_entries")
    .select("id, kind, payload, expires_at")
    .eq("id", id)
    .maybeSingle();
  if (!entry || entry.expires_at < new Date().toISOString()) return false;

  const kind = entry.kind as UndoKind;
  const schema = PAYLOAD_SCHEMAS[kind];
  const parsed = schema?.safeParse(entry.payload);
  if (!parsed?.success) return false;

  let replayed = false;
  switch (kind) {
    case "bulk":
      replayed = await undoBulk(supabase, parsed.data as BulkPayload);
      break;
    case "merge-works":
      replayed = await undoMergeWorks(
        supabase,
        parsed.data as MergeWorksPayload,
      );
      break;
    case "merge-editions":
      replayed = await undoMergeEditions(
        supabase,
        parsed.data as MergeEditionsPayload,
      );
      break;
    case "import":
      replayed = await undoImport(supabase, parsed.data as ImportPayload);
      break;
  }
  if (!replayed) return false;

  const { error: deleteError } = await supabase
    .from("undo_entries")
    .delete()
    .eq("id", entry.id);
  if (deleteError) {
    console.error(`[undo] snapshot cleanup failed: ${deleteError.message}`);
  }
  return true;
}
