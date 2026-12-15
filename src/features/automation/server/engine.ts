import "server-only";

import type { EditionFormat, ReadState } from "@/features/books/schemas";
import type { Supabase } from "@/features/books/server/guard";
import { newestReadFirst } from "@/features/reads/order";
import { fetchAllPages } from "@/lib/supabase/paginate";

import { planRuleActions, type RuleBookContext } from "../evaluate";
import type { AutomationRule, RuleAction, RuleTrigger } from "../schemas";
import { getAutomationRules } from "./queries";

export type RuleEvent = {
  trigger: RuleTrigger;
  workId: string;
  state?: ReadState | null;
  format?: EditionFormat | null;
};

async function applyActionsForWork(
  supabase: Supabase,
  workId: string,
  actions: readonly RuleAction[],
  userId?: string,
): Promise<number> {
  let applied = 0;
  for (const action of actions) {
    if (action.type === "add_to_shelf") {
      const { error } = await supabase.from("shelf_items").insert({
        ...(userId ? { user_id: userId } : {}),
        work_id: workId,
        shelf_id: action.shelfId,
      });
      if (!error) applied += 1;
    } else if (action.type === "remove_from_shelf") {
      const { error } = await supabase
        .from("shelf_items")
        .delete()
        .eq("work_id", workId)
        .eq("shelf_id", action.shelfId);
      if (!error) applied += 1;
    } else if (action.type === "add_tag") {
      const { error } = await supabase.from("work_tags").insert({
        ...(userId ? { user_id: userId } : {}),
        work_id: workId,
        tag_id: action.tagId,
      });
      if (!error) applied += 1;
    }
  }
  return applied;
}

async function loadWorkContext(
  supabase: Supabase,
  workId: string,
  override?: { state?: ReadState | null; format?: EditionFormat | null },
): Promise<RuleBookContext> {
  const [readsRes, editionsRes, tagsRes, shelvesRes] = await Promise.all([
    supabase
      .from("reads")
      .select(
        "state, edition_id, created_at, started_on, finished_on, stopped_on",
      )
      .eq("work_id", workId),
    supabase
      .from("editions")
      .select("id, format, created_at")
      .eq("work_id", workId)
      .order("created_at", { ascending: true }),
    supabase.from("work_tags").select("tag_id").eq("work_id", workId),
    supabase.from("shelf_items").select("shelf_id").eq("work_id", workId),
  ]);

  const sortedReads = [...(readsRes.data ?? [])].sort(newestReadFirst);
  const currentRead = sortedReads[0] ?? null;
  const editions = editionsRes.data ?? [];
  const primaryEdition =
    editions.find((e) => e.id === currentRead?.edition_id) ?? editions[0];

  return {
    workId,
    state:
      override?.state !== undefined
        ? override.state
        : (currentRead?.state ?? null),
    format:
      override?.format !== undefined
        ? override.format
        : (primaryEdition?.format ?? null),
    tagIds: (tagsRes.data ?? []).map((r) => r.tag_id),
    shelfIds: (shelvesRes.data ?? []).map((r) => r.shelf_id),
  };
}

/**
 * Evaluate enabled automation rules for one book after an event. Fails soft
 * when migration 0015 is not yet applied or when a target shelf/tag is gone.
 */
export async function runAutomationRules(
  supabase: Supabase,
  event: RuleEvent,
): Promise<number> {
  const rules = (await getAutomationRules(supabase)).filter(
    (rule) => rule.enabled && rule.trigger === event.trigger,
  );
  if (rules.length === 0) return 0;

  const context = await loadWorkContext(supabase, event.workId, {
    state: event.state,
    format: event.format,
  });
  const actions = planRuleActions(rules, event.trigger, context);
  if (actions.length === 0) return 0;

  return applyActionsForWork(supabase, event.workId, actions);
}

/**
 * Reconcile a set of enabled rules across one reader's existing library.
 * Used both by the explicit "Run rules now" button and the cron reconciler.
 */
export async function reconcileRulesForLibrary(
  supabase: Supabase,
  rules: readonly AutomationRule[],
  userId?: string,
): Promise<number> {
  const active = rules.filter((r) => r.enabled);
  if (active.length === 0) return 0;

  let worksQuery = supabase
    .from("works")
    .select(
      `id,
       editions!editions_work_id_user_id_fkey(id, format, created_at),
       reads(state, edition_id, created_at, started_on, finished_on, stopped_on)`,
    )
    .order("id");
  if (userId) worksQuery = worksQuery.eq("user_id", userId);

  let tagsQuery = supabase
    .from("work_tags")
    .select("work_id, tag_id")
    .order("work_id");
  if (userId) tagsQuery = tagsQuery.eq("user_id", userId);

  let shelvesQuery = supabase
    .from("shelf_items")
    .select("work_id, shelf_id")
    .order("work_id");
  if (userId) shelvesQuery = shelvesQuery.eq("user_id", userId);

  const [worksRes, tagsRes, shelvesRes] = await Promise.all([
    fetchAllPages((from, to) => worksQuery.range(from, to)),
    fetchAllPages((from, to) => tagsQuery.range(from, to)),
    fetchAllPages((from, to) => shelvesQuery.range(from, to)),
  ]);

  if (worksRes.error) return 0;

  const tagsByWork = new Map<string, string[]>();
  for (const row of tagsRes.data) {
    tagsByWork.set(row.work_id, [
      ...(tagsByWork.get(row.work_id) ?? []),
      row.tag_id,
    ]);
  }
  const shelvesByWork = new Map<string, string[]>();
  for (const row of shelvesRes.data) {
    shelvesByWork.set(row.work_id, [
      ...(shelvesByWork.get(row.work_id) ?? []),
      row.shelf_id,
    ]);
  }

  let applied = 0;
  for (const work of worksRes.data) {
    const sortedReads = [...work.reads].sort(newestReadFirst);
    const current = sortedReads[0] ?? null;
    const editions = [...work.editions].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );
    const edition =
      editions.find((e) => e.id === current?.edition_id) ?? editions[0];

    const context: RuleBookContext = {
      workId: work.id,
      state: current?.state ?? null,
      format: edition?.format ?? null,
      tagIds: tagsByWork.get(work.id) ?? [],
      shelfIds: shelvesByWork.get(work.id) ?? [],
    };

    // During reconciliation, evaluate rules regardless of which trigger created them.
    const asMatchingTrigger = active.map((r) => ({
      ...r,
      trigger: "read_state_changed" as const,
    }));
    const actions = planRuleActions(
      asMatchingTrigger,
      "read_state_changed",
      context,
    );
    if (actions.length > 0) {
      applied += await applyActionsForWork(supabase, work.id, actions, userId);
    }
  }
  return applied;
}
