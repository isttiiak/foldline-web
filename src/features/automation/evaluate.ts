import type { EditionFormat, ReadState } from "@/features/books/schemas";

import type { AutomationRule, RuleAction, RuleTrigger } from "./schemas";

export type RuleBookContext = {
  workId: string;
  state: ReadState | null;
  format: EditionFormat | null;
  tagIds: readonly string[];
  shelfIds: readonly string[];
};

export function matchesRule(
  rule: Pick<AutomationRule, "enabled" | "trigger" | "conditions">,
  trigger: RuleTrigger,
  context: RuleBookContext,
): boolean {
  if (!rule.enabled) return false;
  if (rule.trigger !== trigger) return false;

  const { state, tagId, format } = rule.conditions;
  if (state && context.state !== state) return false;
  if (tagId && !context.tagIds.includes(tagId)) return false;
  if (format && context.format !== format) return false;

  return true;
}

/**
 * Compute the deduplicated, non-redundant actions that should run for a book
 * given its current tags, manual shelves, read state, and edition format.
 */
export function planRuleActions(
  rules: readonly AutomationRule[],
  trigger: RuleTrigger,
  context: RuleBookContext,
): RuleAction[] {
  const seen = new Set<string>();
  const planned: RuleAction[] = [];

  for (const rule of rules) {
    if (!matchesRule(rule, trigger, context)) continue;
    const action = rule.action;

    if (
      action.type === "add_to_shelf" &&
      context.shelfIds.includes(action.shelfId)
    ) {
      continue;
    }
    if (
      action.type === "remove_from_shelf" &&
      !context.shelfIds.includes(action.shelfId)
    ) {
      continue;
    }
    if (action.type === "add_tag" && context.tagIds.includes(action.tagId)) {
      continue;
    }

    const key =
      action.type === "add_tag"
        ? `${action.type}:${action.tagId}`
        : `${action.type}:${action.shelfId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    planned.push(action);
  }

  return planned;
}
