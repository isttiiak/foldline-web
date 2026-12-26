import "server-only";

import {
  ruleActionSchema,
  ruleConditionsSchema,
} from "@/features/automation/schemas";
import type { Supabase } from "@/features/books/server/guard";
import {
  saveSettings,
  settingsObject,
} from "@/features/profile/server/settings";
import type { ImportPayload } from "@/features/undo/schemas";
import { isLimitError } from "@/lib/limits";
import type { Json } from "@/lib/supabase/database.types";

import type { Extras } from "../schemas";

export type ExtrasResult = {
  created: Pick<ImportPayload, "goalIds" | "ruleIds" | "profile">;
  problem: "generic" | "tooMany" | null;
};

const goalKey = (goal: {
  metric: string;
  starts_on: string;
  ends_on: string;
  target: number;
}) => [goal.metric, goal.starts_on, goal.ends_on, goal.target].join("|");

/** The same rule, whatever order the database keeps its details in. */
function ruleKey(rule: {
  trigger: string;
  conditions: unknown;
  action: unknown;
}) {
  const conditions = ruleConditionsSchema.safeParse(rule.conditions);
  const action = ruleActionSchema.safeParse(rule.action);
  return JSON.stringify([rule.trigger, conditions.data, action.data]);
}

/** Goals and rules the reader does not have yet, and profile details that are empty. */
export async function restoreExtras(
  supabase: Supabase,
  userId: string,
  { goals, rules, profile }: Extras,
): Promise<ExtrasResult> {
  const created: ExtrasResult["created"] = {
    goalIds: [],
    ruleIds: [],
    profile: {},
  };
  const stop = (
    what: string,
    error: { code?: string; message: string },
  ): ExtrasResult => {
    if (isLimitError(error)) return { created, problem: "tooMany" };
    console.error(`[restore] ${what} failed: ${error.message}`);
    return { created, problem: "generic" };
  };

  const [goalsHere, rulesHere, profileHere] = await Promise.all([
    supabase.from("reading_goals").select("metric, starts_on, ends_on, target"),
    supabase.from("automation_rules").select("trigger, conditions, action"),
    supabase
      .from("profiles")
      .select("bio, preferred_formats, favourite_genres, settings")
      .eq("id", userId)
      .maybeSingle(),
  ]);
  const readError = goalsHere.error ?? rulesHere.error ?? profileHere.error;
  if (readError) return stop("extras read", readError);

  const fresh = <T>(rows: T[], here: string[], keyOf: (row: T) => string) => {
    const seen = new Set(here);
    return rows.flatMap((row) => {
      const key = keyOf(row);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...row, id: crypto.randomUUID() }];
    });
  };

  const newGoals = fresh(goals, (goalsHere.data ?? []).map(goalKey), goalKey);
  if (newGoals.length > 0) {
    const { error } = await supabase.from("reading_goals").insert(newGoals);
    if (error) return stop("goals", error);
    created.goalIds = newGoals.map((goal) => goal.id);
  }
  const newRules = fresh(rules, (rulesHere.data ?? []).map(ruleKey), ruleKey);
  if (newRules.length > 0) {
    const { error } = await supabase.from("automation_rules").insert(
      newRules.map((rule) => ({
        ...rule,
        conditions: rule.conditions as Json,
        action: rule.action as Json,
      })),
    );
    if (error) return stop("rules", error);
    created.ruleIds = newRules.map((rule) => rule.id);
  }

  const here = profileHere.data;
  if (profile && here) {
    const columns = {
      ...(!here.bio && profile.bio && { bio: profile.bio }),
      ...(here.preferred_formats.length === 0 &&
        profile.preferred_formats.length > 0 && {
          preferred_formats: profile.preferred_formats,
        }),
      ...(here.favourite_genres.length === 0 &&
        profile.favourite_genres.length > 0 && {
          favourite_genres: profile.favourite_genres,
        }),
    };
    const settings =
      profile.rating_scale &&
      settingsObject(here.settings).rating_scale === undefined
        ? { rating_scale: profile.rating_scale }
        : {};
    const filled = { ...columns, ...settings };
    if (Object.keys(filled).length > 0) {
      const problem = await saveSettings(supabase, userId, settings, columns);
      if (problem) return stop("profile", { message: problem });
      created.profile = filled;
    }
  }
  return { created, problem: null };
}
