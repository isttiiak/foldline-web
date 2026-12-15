import { EyeOff } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { YearLetterView } from "@/features/letter/components/year-letter-view";
import { getYearLetter } from "@/features/letter/server/queries";
import { getProfile } from "@/features/profile/server/queries";
import { HideStatsButton } from "@/features/stats/components/hide-toggle";
import { todayIn } from "@/features/stats/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("YearLetter");
  return { title: t("metaTitle") };
}

export default async function YearLetterPage({
  searchParams,
}: PageProps<"/app/stats/letter">) {
  const tStats = await getTranslations("Stats");
  const profile = await getProfile();

  if (profile?.hideStats) {
    return (
      <div className="flex flex-1 flex-col gap-8">
        <h1 className="text-4xl font-semibold tracking-tight">
          <span className="text-sunrise">{tStats("title")}</span>
        </h1>
        <section className="flex flex-col items-start gap-5 rounded-3xl border bg-card/60 p-8">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-teal/15 text-teal">
            <EyeOff className="size-6" aria-hidden />
          </span>
          <h2 className="text-xl font-semibold">{tStats("hiddenTitle")}</h2>
          <p className="max-w-md text-muted-foreground">
            {tStats("hiddenBody")}
          </p>
          <HideStatsButton hidden prominent />
        </section>
      </div>
    );
  }

  const timeZone = profile?.timezone ?? "UTC";
  const thisYear = Number(todayIn(timeZone).slice(0, 4));
  const asked = Number((await searchParams).year);
  const year =
    Number.isInteger(asked) && asked >= 1900 && asked <= thisYear
      ? asked
      : thisYear;

  const letter = await getYearLetter(year, timeZone);

  return <YearLetterView letter={letter} />;
}
