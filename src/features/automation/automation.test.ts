import { describe, expect, it } from "vitest";

import { matchesRule, planRuleActions, type RuleBookContext } from "./evaluate";
import { type AutomationRule, createRuleSchema } from "./schemas";

const shelfA = "11111111-1111-4111-8111-111111111111";
const shelfB = "22222222-2222-4222-8222-222222222222";
const tagA = "33333333-3333-4333-8333-333333333333";
const tagB = "44444444-4444-4444-8444-444444444444";

describe("automation rule schemas", () => {
  it("validates a shelf rule with state and tag conditions", () => {
    const parsed = createRuleSchema.safeParse({
      name: "Shelve finished Bengali books",
      trigger: "read_state_changed",
      conditions: { state: "finished", tagId: tagA, format: null },
      action: { type: "add_to_shelf", shelfId: shelfA },
    });
    expect(parsed.success).toBe(true);
  });

  it("refuses blank rule names", () => {
    const parsed = createRuleSchema.safeParse({
      name: "   ",
      trigger: "book_added",
      conditions: {},
      action: { type: "add_tag", tagId: tagA },
    });
    expect(parsed.success).toBe(false);
  });
});

describe("rule evaluation", () => {
  const rule: AutomationRule = {
    id: "r1",
    name: "Finished tagged X -> shelf A",
    trigger: "read_state_changed",
    conditions: { state: "finished", tagId: tagA, format: "paperback" },
    action: { type: "add_to_shelf", shelfId: shelfA },
    enabled: true,
    createdAt: "2026-10-17T00:00:00Z",
  };

  const context: RuleBookContext = {
    workId: "w1",
    state: "finished",
    format: "paperback",
    tagIds: [tagA],
    shelfIds: [shelfB],
  };

  it("matches only when enabled, trigger, and all conditions match", () => {
    expect(matchesRule(rule, "read_state_changed", context)).toBe(true);
    expect(
      matchesRule({ ...rule, enabled: false }, "read_state_changed", context),
    ).toBe(false);
    expect(matchesRule(rule, "book_tagged", context)).toBe(false);
    expect(
      matchesRule(rule, "read_state_changed", { ...context, tagIds: [] }),
    ).toBe(false);
  });

  it("run now, looks only at books its own When could have happened to", () => {
    const anyBook = { state: null, tagId: null, format: null };
    const bare = { ...context, state: null, tagIds: [] };
    const now = (trigger: AutomationRule["trigger"], book: RuleBookContext) =>
      matchesRule({ ...rule, trigger, conditions: anyBook }, "now", book);
    expect(now("book_tagged", context)).toBe(true);
    expect(now("book_tagged", bare)).toBe(false);
    expect(now("read_state_changed", context)).toBe(true);
    expect(now("read_state_changed", bare)).toBe(false);
    expect(now("book_added", bare)).toBe(true);
  });

  it("skips already-applied actions and deduplicates repeated actions", () => {
    const rules: AutomationRule[] = [
      rule,
      { ...rule, id: "r2" },
      {
        id: "r3",
        name: "Already on shelf B",
        trigger: "read_state_changed",
        conditions: { state: "finished", tagId: null, format: null },
        action: { type: "add_to_shelf", shelfId: shelfB },
        enabled: true,
        createdAt: "2026-10-17T00:00:00Z",
      },
      {
        id: "r4",
        name: "Remove from shelf B",
        trigger: "read_state_changed",
        conditions: { state: "finished", tagId: null, format: null },
        action: { type: "remove_from_shelf", shelfId: shelfB },
        enabled: true,
        createdAt: "2026-10-17T00:00:00Z",
      },
      {
        id: "r5",
        name: "Add tag B",
        trigger: "read_state_changed",
        conditions: { state: "finished", tagId: null, format: null },
        action: { type: "add_tag", tagId: tagB },
        enabled: true,
        createdAt: "2026-10-17T00:00:00Z",
      },
    ];

    expect(planRuleActions(rules, "read_state_changed", context)).toEqual([
      { type: "add_to_shelf", shelfId: shelfA },
      { type: "remove_from_shelf", shelfId: shelfB },
      { type: "add_tag", tagId: tagB },
    ]);
  });
});
