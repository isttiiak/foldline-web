"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

const LONG = 480;

/** A description or biography: the first lines, and the rest on request. */
export function LongText({ text, lang }: { text: string; lang?: string }) {
  const t = useTranslations("Common.longText");
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const long = text.length > LONG;

  return (
    <div className="flex flex-col gap-2">
      <p
        id={id}
        lang={lang}
        className={
          long && !expanded
            ? "line-clamp-6 leading-relaxed break-words whitespace-pre-line text-foreground/90"
            : "leading-relaxed break-words whitespace-pre-line text-foreground/90"
        }
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
          aria-controls={id}
          className="w-fit press rounded-lg text-sm text-amber hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          {t(expanded ? "less" : "more")}
        </button>
      )}
    </div>
  );
}
