import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { HighlightsHub } from "@/features/highlights/components/highlights-hub";
import { getAllHighlights } from "@/features/highlights/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Highlights");
  return { title: t("metaTitle") };
}

export default async function HighlightsPage() {
  const t = await getTranslations("Highlights");
  const highlights = await getAllHighlights();

  return (
    <div className="flex flex-1 flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-4xl font-semibold tracking-tight">
          <span className="text-sunrise">{t("title")}</span>
        </h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <HighlightsHub highlights={highlights} />
    </div>
  );
}
