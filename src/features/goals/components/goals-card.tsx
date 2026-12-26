"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import type { GoalWithProgress } from "../compute";
import { useGoalText } from "../hooks/use-goal-text";
import { GoalMoment } from "./goal-moment";
import { GoalProgress } from "./goal-progress";

const MAX_SHOWN = 3;

/**
 * One slim row on the library page with the reader's current, visible goals.
 * Renders nothing at all when there are none.
 */
export function GoalsCard({ goals }: { goals: GoalWithProgress[] }) {
  const t = useTranslations("Goals.card");
  const text = useGoalText();
  const shown = goals
    .filter((goal) => !goal.hidden && goal.timeline === "current")
    .slice(0, MAX_SHOWN);

  return (
    <>
      {shown.length > 0 && (
        <section
          aria-labelledby="goals-card-title"
          className="flex enter flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border bg-card/60 px-5 py-3 backdrop-blur-sm"
        >
          <h2 id="goals-card-title" className="sr-only">
            {t("title")}
          </h2>
          <ul className="flex min-w-0 flex-1 flex-wrap gap-x-8 gap-y-3">
            {shown.map((goal) => (
              <li
                key={goal.id}
                className="flex min-w-48 flex-1 flex-col gap-1.5"
              >
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate font-medium">
                    {text.name(goal)}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {text.progress(goal)}
                  </span>
                </p>
                <GoalProgress fraction={goal.fraction} reached={goal.reached} />
              </li>
            ))}
          </ul>
          <Link
            href="/app/goals"
            className="inline-flex items-center gap-1 rounded-lg text-sm font-medium text-amber hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            {t("all")}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>
      )}
      <GoalMoment goals={goals} />
    </>
  );
}
