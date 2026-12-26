"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Field, fieldClass } from "@/components/form-field";
import {
  type BookSearch,
  EMPTY_SEARCH,
  SEARCH_SORTS,
  type SearchSort,
} from "@/features/metadata/search";
import { toAsciiDigits } from "@/lib/text";
import { cn } from "@/lib/utils";

import { LANGUAGES, useLanguageName } from "../languages";

const TEXT_FILTERS = ["title", "author", "publisher", "subject"] as const;
const YEAR_FILTERS = ["from", "to"] as const;

/** The filters as typed: a year may be half written, in 0-9 or ০-৯. */
export type SearchFilterValues = Record<
  (typeof TEXT_FILTERS)[number] | (typeof YEAR_FILTERS)[number] | "language",
  string
> & { sort: SearchSort };

export const NO_FILTERS: SearchFilterValues = {
  title: "",
  author: "",
  publisher: "",
  subject: "",
  language: "",
  from: "",
  to: "",
  sort: "relevance",
};

/** A year once all four digits are there. */
function year(value: string): number | null {
  const digits = toAsciiDigits(value).trim();
  return /^\d{4}$/.test(digits) ? Number(digits) : null;
}

/** What the box and the filters ask for together. */
export function toBookSearch(
  q: string,
  filters: SearchFilterValues,
): BookSearch {
  return {
    ...EMPTY_SEARCH,
    ...filters,
    q,
    language: filters.language || null,
    from: year(filters.from),
    to: year(filters.to),
  };
}

const FILTERS = [...TEXT_FILTERS, ...YEAR_FILTERS, "language"] as const;

/** How many filters are set. The order is not one. */
export function countFilters(values: SearchFilterValues): number {
  return FILTERS.filter((name) => values[name].trim()).length;
}

/** One "Filters" button with the panel it opens, and the order beside it. */
export function SearchFilters({
  values,
  onChange,
}: {
  values: SearchFilterValues;
  onChange: (values: SearchFilterValues) => void;
}) {
  const t = useTranslations("AddBook.filters");
  const languageName = useLanguageName();
  const id = useId();
  const count = countFilters(values);
  const [open, setOpen] = useState(count > 0);
  const set = (change: Partial<SearchFilterValues>) =>
    onChange({ ...values, ...change });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-label={count > 0 ? t("openWith", { count }) : undefined}
          aria-expanded={open}
          aria-controls={open ? `${id}-panel` : undefined}
          onClick={() => setOpen((current) => !current)}
          className={cn(
            fieldClass,
            "flex h-10 w-auto items-center gap-2 text-sm",
            (open || count > 0) && "border-amber/40",
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {t("open")}
          {count > 0 && (
            <span className="rounded-full bg-amber/20 px-1.5 text-xs font-semibold text-amber tabular-nums">
              {count}
            </span>
          )}
        </button>
        <select
          aria-label={t("sort")}
          value={values.sort}
          onChange={(event) => set({ sort: event.target.value as SearchSort })}
          className={cn(
            fieldClass,
            "h-10 w-auto flex-1 appearance-auto py-0 pr-8 sm:flex-none",
          )}
        >
          {SEARCH_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {t(`sorts.${sort}`)}
            </option>
          ))}
        </select>
        {count > 0 && (
          <button
            type="button"
            onClick={() => onChange({ ...NO_FILTERS, sort: values.sort })}
            className="press rounded-lg px-2 py-1 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            {t("clear")}
          </button>
        )}
      </div>

      {open && (
        <div
          id={`${id}-panel`}
          className="grid gap-4 rounded-2xl border border-border/70 bg-card/60 p-4 sm:grid-cols-2 sm:p-5"
        >
          {TEXT_FILTERS.map((name) => (
            <Field key={name} id={`${id}-${name}`} label={t(name)}>
              <input
                id={`${id}-${name}`}
                value={values[name]}
                onChange={(event) => set({ [name]: event.target.value })}
                maxLength={100}
                autoComplete="off"
                placeholder={t(`examples.${name}`)}
                className={cn(fieldClass, "h-11")}
              />
            </Field>
          ))}
          <Field id={`${id}-language`} label={t("language")}>
            <select
              id={`${id}-language`}
              value={values.language}
              onChange={(event) => set({ language: event.target.value })}
              className={cn(fieldClass, "h-11 appearance-auto py-0")}
            >
              <option value="">{t("anyLanguage")}</option>
              {LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {languageName(code)}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {YEAR_FILTERS.map((name) => (
              <Field key={name} id={`${id}-${name}`} label={t(name)}>
                <input
                  id={`${id}-${name}`}
                  value={values[name]}
                  onChange={(event) => set({ [name]: event.target.value })}
                  inputMode="numeric"
                  maxLength={4}
                  autoComplete="off"
                  placeholder={t(`examples.${name}`)}
                  className={cn(fieldClass, "h-11")}
                />
              </Field>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
