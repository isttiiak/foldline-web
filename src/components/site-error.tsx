"use client";

import { useTranslations } from "next-intl";

import { FoldMark } from "@/components/brand/fold-mark";

/** The whole-page error card, for when the app around it is gone. */
export function SiteError({ retry }: { retry: () => void }) {
  const t = useTranslations("Errors.site");
  const b = useTranslations("Brand");
  return (
    <main
      role="alert"
      className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12"
    >
      <title>{t("title")}</title>
      <div className="flex flex-col items-center gap-6 rounded-[2rem] border bg-card/70 p-8 text-center sm:p-10">
        <FoldMark label={b("markLabel")} className="size-14" />
        <h1 className="text-3xl font-semibold tracking-tight">
          <span className="text-sunrise">{t("title")}</span>
        </h1>
        <p className="leading-relaxed text-muted-foreground">{t("body")}</p>
        <button
          type="button"
          onClick={() => retry()}
          className="press rounded-full border border-amber/25 px-5 py-2 text-sm font-medium text-amber hover:bg-amber/10 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          {t("retry")}
        </button>
      </div>
    </main>
  );
}
