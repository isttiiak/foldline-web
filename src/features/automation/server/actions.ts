"use server";

import { getTranslations } from "next-intl/server";

import { refreshLibrary, signedInClient } from "@/features/books/server/guard";
import { RATE_LIMITS } from "@/features/rate-limit/policies";
import { emptyBulk } from "@/features/undo/schemas";
import { recordUndo, type UndoOffer } from "@/features/undo/server/undo";
import { type ActionResult, invalidFields } from "@/lib/action-result";
import type { Json } from "@/lib/supabase/database.types";

import { createRuleSchema, ruleIdSchema, toggleRuleSchema } from "../schemas";
import { booksChanged, previewRules, runRulesOnLibrary } from "./engine";

export type RuleActionResult = ActionResult<{ status: "saved" }, "notReady">;

const rateLimited = { status: "error", reason: "rateLimited" } as const;
const generic = { status: "error", reason: "generic" } as const;
const notReady = { status: "error", reason: "notReady" } as const;

function failed(what: string, error: { code?: string; message: string }) {
  if (error.code === "PGRST205") return notReady;
  console.error(`[automation] ${what} failed: ${error.message}`);
  return generic;
}

/** Create a user-defined shelf or tag rule. */
export async function createRuleAction(
  input: unknown,
): Promise<RuleActionResult> {
  const parsed = createRuleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      reason: "invalid",
      fields: invalidFields(parsed.error),
    };
  }
  const session = await signedInClient(RATE_LIMITS.libraryEdit);
  if (!session) return rateLimited;

  const { name, trigger, conditions, action } = parsed.data;
  const { error } = await session.supabase.from("automation_rules").insert({
    name,
    trigger,
    conditions: conditions as unknown as Json,
    action: action as unknown as Json,
    enabled: true,
  });
  if (error) return failed("create", error);

  refreshLibrary();
  return { status: "saved" };
}

/** Pause or resume an automation rule. */
export async function toggleRuleAction(
  input: unknown,
): Promise<RuleActionResult> {
  const parsed = toggleRuleSchema.safeParse(input);
  if (!parsed.success) return { status: "error", reason: "invalid" };
  const session = await signedInClient(RATE_LIMITS.libraryEdit);
  if (!session) return rateLimited;

  const { data, error } = await session.supabase
    .from("automation_rules")
    .update({ enabled: parsed.data.enabled })
    .eq("id", parsed.data.ruleId)
    .select("id");
  if (error) return failed("toggle", error);
  if (!data.length) return generic;

  refreshLibrary();
  return { status: "saved" };
}

/** Remove an automation rule permanently. */
export async function deleteRuleAction(
  input: unknown,
): Promise<RuleActionResult> {
  const parsed = ruleIdSchema.safeParse(input);
  if (!parsed.success) return { status: "error", reason: "invalid" };
  const session = await signedInClient(RATE_LIMITS.libraryEdit);
  if (!session) return rateLimited;

  const { error } = await session.supabase
    .from("automation_rules")
    .delete()
    .eq("id", parsed.data.ruleId);
  if (error) return failed("delete", error);

  refreshLibrary();
  return { status: "saved" };
}

/** How many books "Run rules now" would change. Nothing is written. */
export async function previewRulesAction(): Promise<
  ActionResult<{ status: "saved"; books: number }>
> {
  const session = await signedInClient(RATE_LIMITS.libraryEdit);
  if (!session) return rateLimited;
  try {
    const changes = await previewRules(session.supabase);
    return { status: "saved", books: booksChanged(changes) };
  } catch (error) {
    console.error("[automation] preview failed:", error);
    return generic;
  }
}

/** Run every active rule across the library. It can be undone for a day. */
export async function runRulesNowAction(): Promise<
  ActionResult<{ status: "saved"; books: number; undo: UndoOffer | null }>
> {
  const session = await signedInClient(RATE_LIMITS.bulkEdit);
  if (!session) return rateLimited;
  const { supabase } = session;
  const t = await getTranslations("Rules");
  try {
    const changes = await runRulesOnLibrary(supabase);
    const books = booksChanged(changes);
    const undo =
      books > 0
        ? await recordUndo(supabase, "bulk", t("undoLabel", { count: books }), {
            ...emptyBulk(),
            ...changes,
          })
        : null;
    refreshLibrary();
    return { status: "saved", books, undo };
  } catch (error) {
    console.error("[automation] run failed:", error);
    return generic;
  }
}
