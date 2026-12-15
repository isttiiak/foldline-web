import "server-only";

import type { Supabase } from "@/features/books/server/guard";
import { fetchAllPages } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";

import {
  type AutomationRule,
  RULE_TRIGGERS,
  type RuleTrigger,
  ruleActionSchema,
  ruleConditionsSchema,
} from "../schemas";

function parseRuleRow(row: {
  id: string;
  name: string;
  trigger: string;
  conditions: unknown;
  action: unknown;
  enabled: boolean;
  created_at: string;
}): AutomationRule | null {
  if (!(RULE_TRIGGERS as readonly string[]).includes(row.trigger)) return null;
  const conditions = ruleConditionsSchema.safeParse(row.conditions);
  const action = ruleActionSchema.safeParse(row.action);
  if (!conditions.success || !action.success) return null;

  return {
    id: row.id,
    name: row.name,
    trigger: row.trigger as RuleTrigger,
    conditions: conditions.data,
    action: action.data,
    enabled: row.enabled,
    createdAt: row.created_at,
  };
}

/**
 * Load the reader's automation rules. Fails soft with an empty list if
 * migration 0015 has not been applied yet.
 */
export async function getAutomationRules(
  supabase?: Supabase,
): Promise<AutomationRule[]> {
  const client = supabase ?? (await createClient());
  const { data, error } = await fetchAllPages((from, to) =>
    client
      .from("automation_rules")
      .select("id, name, trigger, conditions, action, enabled, created_at")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) {
    if (error.code !== "PGRST205") {
      console.error(`[automation] read failed: ${error.message}`);
    }
    return [];
  }

  return data.flatMap((row) => {
    const parsed = parseRuleRow(row);
    return parsed ? [parsed] : [];
  });
}

export { parseRuleRow };
