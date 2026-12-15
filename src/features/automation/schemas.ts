import { z } from "zod";

import { EDITION_FORMATS, READ_STATES } from "@/features/books/schemas";

export const RULE_TRIGGERS = [
  "read_state_changed",
  "book_tagged",
  "book_added",
] as const;
export type RuleTrigger = (typeof RULE_TRIGGERS)[number];

export const RULE_ACTION_TYPES = [
  "add_to_shelf",
  "remove_from_shelf",
  "add_tag",
] as const;
export type RuleActionType = (typeof RULE_ACTION_TYPES)[number];

export const ruleConditionsSchema = z.object({
  state: z.enum(READ_STATES).nullable().optional().default(null),
  tagId: z.uuid().nullable().optional().default(null),
  format: z.enum(EDITION_FORMATS).nullable().optional().default(null),
});
export type RuleConditions = z.infer<typeof ruleConditionsSchema>;

export const ruleActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add_to_shelf"), shelfId: z.uuid() }),
  z.object({ type: z.literal("remove_from_shelf"), shelfId: z.uuid() }),
  z.object({ type: z.literal("add_tag"), tagId: z.uuid() }),
]);
export type RuleAction = z.infer<typeof ruleActionSchema>;

export const createRuleSchema = z.object({
  name: z.string().trim().min(1).max(80),
  trigger: z.enum(RULE_TRIGGERS),
  conditions: ruleConditionsSchema.default({
    state: null,
    tagId: null,
    format: null,
  }),
  action: ruleActionSchema,
});
export type CreateRuleInput = z.input<typeof createRuleSchema>;

export const toggleRuleSchema = z.object({
  ruleId: z.uuid(),
  enabled: z.boolean(),
});

export const ruleIdSchema = z.object({
  ruleId: z.uuid(),
});

export type AutomationRule = {
  id: string;
  name: string;
  trigger: RuleTrigger;
  conditions: RuleConditions;
  action: RuleAction;
  enabled: boolean;
  createdAt: string;
};
