import "server-only";

import type { Supabase } from "@/features/books/server/guard";
import { newestReadFirst } from "@/features/reads/order";
import type { BulkPayload } from "@/features/undo/schemas";
import { chunkItems, fetchAllPages } from "@/lib/supabase/paginate";

import { planRuleActions, type RuleBookContext } from "../evaluate";
import type { AutomationRule, RuleTrigger } from "../schemas";
import { getAutomationRules } from "./queries";

/** What rules changed, in the shape a bulk undo puts back. */
export type RuleChanges = Pick<
  BulkPayload,
  "addedTags" | "addedShelfItems" | "removedShelfItems"
>;

const IDS_PER_READ = 100;
const ROWS_PER_WRITE = 500;

export const noChanges = (): RuleChanges => ({
  addedTags: [],
  addedShelfItems: [],
  removedShelfItems: [],
});

/** How many different books these changes touch. */
export function booksChanged(changes: RuleChanges): number {
  return new Set(
    [
      ...changes.addedTags,
      ...changes.addedShelfItems,
      ...changes.removedShelfItems,
    ].map((row) => row.work_id),
  ).size;
}

/** Rules whose shelf or tag still exists; the others have nothing to act on. */
async function withLiveTargets(
  supabase: Supabase,
  rules: AutomationRule[],
): Promise<AutomationRule[]> {
  const tagIds = rules.flatMap(({ action }) =>
    action.type === "add_tag" ? [action.tagId] : [],
  );
  const shelfIds = rules.flatMap(({ action }) =>
    action.type === "add_tag" ? [] : [action.shelfId],
  );
  const [tags, shelves] = await Promise.all([
    tagIds.length
      ? supabase.from("tags").select("id").in("id", tagIds)
      : { data: [], error: null },
    shelfIds.length
      ? supabase
          .from("shelves")
          .select("id")
          .eq("kind", "manual")
          .in("id", shelfIds)
      : { data: [], error: null },
  ]);
  const error = tags.error ?? shelves.error;
  if (error) throw new Error(`targets read failed: ${error.message}`);
  const live = new Set(
    [...(tags.data ?? []), ...(shelves.data ?? [])].map((row) => row.id),
  );
  return rules.filter(({ action }) =>
    live.has(action.type === "add_tag" ? action.tagId : action.shelfId),
  );
}

/** The books as rules see them: these ones, or the whole library. */
async function readContexts(
  supabase: Supabase,
  workIds: readonly string[] | "all",
): Promise<(RuleBookContext & { readId: string | null })[]> {
  const books = () =>
    supabase
      .from("works")
      .select(
        `id,
         editions!editions_work_id_user_id_fkey(id, format, created_at),
         reads(id, state, edition_id, created_at, started_on, finished_on, stopped_on),
         work_tags(tag_id),
         shelf_items(shelf_id)`,
      )
      .order("id");
  const pages =
    workIds === "all"
      ? [await fetchAllPages((from, to) => books().range(from, to))]
      : await Promise.all(
          chunkItems(workIds, IDS_PER_READ).map((ids) => books().in("id", ids)),
        );

  return pages.flatMap(({ data, error }) => {
    if (error) throw new Error(`books read failed: ${error.message}`);
    return (data ?? []).map((work) => {
      const current = [...work.reads].sort(newestReadFirst)[0];
      const editions = [...work.editions].sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      );
      const edition =
        editions.find((e) => e.id === current?.edition_id) ?? editions[0];
      return {
        workId: work.id,
        readId: current?.id ?? null,
        state: current?.state ?? null,
        format: edition?.format ?? null,
        tagIds: work.work_tags.map((row) => row.tag_id),
        shelfIds: work.shelf_items.map((row) => row.shelf_id),
      };
    });
  });
}

/** What the rules would change on these books. Nothing is written. */
async function planChanges(
  supabase: Supabase,
  rules: AutomationRule[],
  trigger: RuleTrigger | "now",
  workIds: readonly string[] | "all",
  readId?: string,
): Promise<RuleChanges> {
  const planned = noChanges();
  const live = await withLiveTargets(supabase, rules);
  if (live.length === 0) return planned;
  for (const context of await readContexts(supabase, workIds)) {
    // An earlier read changed: the book itself is where it was.
    if (readId !== undefined && context.readId !== readId) continue;
    const work_id = context.workId;
    for (const action of planRuleActions(live, trigger, context)) {
      if (action.type === "add_tag") {
        planned.addedTags.push({ work_id, tag_id: action.tagId });
      } else if (action.type === "add_to_shelf") {
        planned.addedShelfItems.push({ work_id, shelf_id: action.shelfId });
      } else {
        planned.removedShelfItems.push({ work_id, shelf_id: action.shelfId });
      }
    }
  }
  return planned;
}

/**
 * Write planned changes in batches. Returns the rows that really changed: a
 * failed batch is logged and left out, so an undo never touches it.
 */
async function writeChanges(
  supabase: Supabase,
  planned: RuleChanges,
): Promise<RuleChanges> {
  const done = noChanges();
  const failed = (what: string, message: string) =>
    console.error(`[automation] ${what} failed: ${message}`);

  for (const rows of chunkItems(planned.addedTags, ROWS_PER_WRITE)) {
    const { data, error } = await supabase
      .from("work_tags")
      .upsert(rows, { ignoreDuplicates: true })
      .select("work_id, tag_id");
    if (error) failed("tagging", error.message);
    else done.addedTags.push(...data);
  }
  for (const rows of chunkItems(planned.addedShelfItems, ROWS_PER_WRITE)) {
    const { data, error } = await supabase
      .from("shelf_items")
      .upsert(rows, { ignoreDuplicates: true })
      .select("work_id, shelf_id");
    if (error) failed("shelving", error.message);
    else done.addedShelfItems.push(...data);
  }
  const byShelf = new Map<string, string[]>();
  for (const { shelf_id, work_id } of planned.removedShelfItems) {
    byShelf.set(shelf_id, [...(byShelf.get(shelf_id) ?? []), work_id]);
  }
  for (const [shelfId, workIds] of byShelf) {
    for (const ids of chunkItems(workIds, IDS_PER_READ)) {
      const { data, error } = await supabase
        .from("shelf_items")
        .delete()
        .eq("shelf_id", shelfId)
        .in("work_id", ids)
        .select("work_id, shelf_id");
      if (error) failed("unshelving", error.message);
      else done.removedShelfItems.push(...data);
    }
  }
  return done;
}

/**
 * Run the reader's rules on books something just happened to, and return what
 * they changed. Never throws: the reader's own change stands even when a rule
 * cannot run. A tag added here does not set off other rules. With a `readId`,
 * nothing runs unless that is the book's current read.
 */
export async function runRules(
  supabase: Supabase,
  event: {
    trigger: RuleTrigger;
    workIds: readonly string[];
    readId?: string;
  },
): Promise<RuleChanges> {
  try {
    if (event.workIds.length === 0) return noChanges();
    const rules = (await getAutomationRules(supabase)).filter(
      (rule) => rule.enabled && rule.trigger === event.trigger,
    );
    if (rules.length === 0) return noChanges();
    return await writeChanges(
      supabase,
      await planChanges(
        supabase,
        rules,
        event.trigger,
        event.workIds,
        event.readId,
      ),
    );
  } catch (error) {
    console.error("[automation] rules did not run:", error);
    return noChanges();
  }
}

/** What "Run rules now" would change across the whole library. Throws when it cannot tell. */
export async function previewRules(supabase: Supabase): Promise<RuleChanges> {
  const rules = (await getAutomationRules(supabase)).filter((r) => r.enabled);
  if (rules.length === 0) return noChanges();
  return planChanges(supabase, rules, "now", "all");
}

/** Run every active rule across the whole library, because the reader asked. */
export async function runRulesOnLibrary(
  supabase: Supabase,
): Promise<RuleChanges> {
  return writeChanges(supabase, await previewRules(supabase));
}
