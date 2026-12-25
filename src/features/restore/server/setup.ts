import "server-only";

import type { Supabase } from "@/features/books/server/guard";
import { isMeaningfulQuery, type SmartQuery } from "@/features/shelves/schemas";
import type { ImportPayload } from "@/features/undo/schemas";
import { isLimitError } from "@/lib/limits";
import type { Json } from "@/lib/supabase/database.types";

import type { IdMap } from "../bundles";
import type { Setup } from "../schemas";

const key = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();

export type SetupResult = {
  ids: IdMap;
  created: Pick<
    ImportPayload,
    "tagIds" | "shelfIds" | "statusIds" | "fieldIds"
  >;
  /** Why it stopped before the end, if it did. What was created is still listed. */
  problem: "generic" | "tooMany" | null;
};

/**
 * Bring back tags, statuses, fields and shelves: the reader's own one with the same
 * name when there is one (left as it is), a new one otherwise.
 */
export async function restoreSetup(
  supabase: Supabase,
  setup: Setup,
): Promise<SetupResult> {
  const ids: IdMap = {};
  const created = {
    tagIds: [] as string[],
    shelfIds: [] as string[],
    statusIds: [] as string[],
    fieldIds: [] as string[],
  };
  const stop = (
    what: string,
    error: { code?: string; message: string },
  ): SetupResult => {
    if (isLimitError(error)) return { ids, created, problem: "tooMany" };
    console.error(`[restore] ${what} failed: ${error.message}`);
    return { ids, created, problem: "generic" };
  };

  /**
   * Match each row by name, and make the ones that are missing. `same` says whether
   * what has the name can stand in; if it cannot, the row is left out.
   */
  async function bring<R extends { ref: string; name: string }, H>(
    rows: R[],
    here: H[],
    options: {
      id: (item: H) => string;
      name: (item: H) => string;
      same: (item: H, row: R) => boolean;
      /** Names need not be unique: one that does not match is made anyway. */
      repeats?: boolean;
      created: string[];
      insert: (
        rows: (Omit<R, "ref"> & { id: string; position: number })[],
      ) => PromiseLike<{ error: { code?: string; message: string } | null }>;
    },
  ) {
    const byName = new Map<string, H[]>();
    for (const item of here) {
      const name = key(options.name(item));
      byName.set(name, [...(byName.get(name) ?? []), item]);
    }
    const missing: (Omit<R, "ref"> & { id: string; position: number })[] = [];
    const made = new Map<string, string>();
    for (const { ref, ...row } of rows) {
      const name = key(row.name);
      const named = byName.get(name) ?? [];
      const match = named.find((item) =>
        options.same(item, { ref, ...row } as R),
      );
      if (match) {
        ids[ref] = options.id(match);
        continue;
      }
      if (!options.repeats) {
        const twin = made.get(name);
        if (twin) ids[ref] = twin;
        if (twin || named.length > 0) continue;
      }
      const id = crypto.randomUUID();
      made.set(name, id);
      ids[ref] = id;
      missing.push({ ...row, id, position: here.length + missing.length });
    }
    if (missing.length === 0) return null;
    const { error } = await options.insert(missing);
    if (error) return error;
    options.created.push(...missing.map((row) => row.id));
    return null;
  }

  const [tags, statuses, fields, shelves] = await Promise.all([
    supabase.from("tags").select("id, name"),
    supabase.from("custom_statuses").select("id, name, base_state"),
    supabase.from("custom_fields").select("id, name, kind"),
    supabase.from("shelves").select("id, name, kind"),
  ]);
  const readError =
    tags.error ?? statuses.error ?? fields.error ?? shelves.error;
  if (readError) return stop("setup read", readError);
  const named = {
    id: (item: { id: string }) => item.id,
    name: (item: { name: string }) => item.name,
  };

  const tagError = await bring(setup.tags, tags.data ?? [], {
    ...named,
    same: () => true,
    created: created.tagIds,
    insert: (rows) =>
      supabase.from("tags").insert(
        rows.map(({ id, name, tone, created_at }) => ({
          id,
          name,
          tone,
          created_at,
        })),
      ),
  });
  if (tagError) return stop("tags", tagError);

  const statusError = await bring(setup.statuses, statuses.data ?? [], {
    ...named,
    same: (item, row) => item.base_state === row.base_state,
    created: created.statusIds,
    insert: (rows) => supabase.from("custom_statuses").insert(rows),
  });
  if (statusError) return stop("statuses", statusError);

  const fieldError = await bring(setup.fields, fields.data ?? [], {
    ...named,
    same: (item, row) => item.kind === row.kind,
    created: created.fieldIds,
    insert: (rows) => supabase.from("custom_fields").insert(rows),
  });
  if (fieldError) return stop("fields", fieldError);

  // A smart shelf may look for a tag or a status, which has a new id by now.
  const queryHere = (query: SmartQuery): SmartQuery | null => {
    const { tag, status, ...rest } = query;
    if ((tag && !ids[tag]) || (status && !ids[status])) return null;
    const next: SmartQuery = {
      ...rest,
      ...(tag && { tag: ids[tag] }),
      ...(status && { status: ids[status] }),
    };
    return isMeaningfulQuery(next) ? next : null;
  };
  const shelfRows = setup.shelves.flatMap((shelf) => {
    if (!shelf.query) return [shelf];
    const query = queryHere(shelf.query);
    return query ? [{ ...shelf, query }] : [];
  });
  const shelfError = await bring(shelfRows, shelves.data ?? [], {
    ...named,
    same: (item, row) => item.kind === row.kind,
    repeats: true,
    created: created.shelfIds,
    insert: (rows) =>
      supabase
        .from("shelves")
        .insert(rows.map((row) => ({ ...row, query: row.query as Json }))),
  });
  if (shelfError) return stop("shelves", shelfError);

  return { ids, created, problem: null };
}
