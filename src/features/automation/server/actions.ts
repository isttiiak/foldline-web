"use server";

import { refreshLibrary, signedInClient } from "@/features/books/server/guard";
import { RATE_LIMITS } from "@/features/rate-limit/policies";
import { type ActionResult, invalidFields } from "@/lib/action-result";
import type { Json } from "@/lib/supabase/database.types";

import { createRuleSchema, ruleIdSchema, toggleRuleSchema } from "../schemas";
import { reconcileRulesForLibrary } from "./engine";
import { getAutomationRules } from "./queries";

export type RuleActionResult = ActionResult<
  { status: "saved"; applied?: number },
  "notReady"
>;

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

/** Run all enabled rules across the reader's existing library now. */
export async function runRulesNowAction(): Promise<RuleActionResult> {
  const session = await signedInClient(RATE_LIMITS.bulkEdit);
  if (!session) return rateLimited;

  const rules = await getAutomationRules(session.supabase);
  const applied = await reconcileRulesForLibrary(session.supabase, rules);
  refreshLibrary();
  return { status: "saved", applied };
}
