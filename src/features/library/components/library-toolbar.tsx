"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { ChoiceChips } from "@/components/choice-chips";
import { fieldClass } from "@/components/form-field";
import {
  EDITION_FORMATS,
  READ_STATES,
  type ReadState,
} from "@/features/books/schemas";
import { SaveSmartShelf } from "@/features/shelves/components/save-smart-shelf";
import { cn } from "@/lib/utils";

import {
  libraryHref,
  SORTS,
  type LibraryParams,
  type StateCounts,
} from "../query";

const SEARCH_DELAY_MS = 300;
const STATE_OPTIONS = ["all", ...READ_STATES] as const;

export type Named = { id: string; name: string };

/**
 * Search, sort and state chips for the library, with everything else behind one
 * "Filters" button. What is on shows as chips. Every choice lives in the URL.
 */
export function LibraryToolbar({
  params,
  counts,
  tags = [],
  shelves = [],
  statuses = [],
  seriesNames = [],
}: {
  params: LibraryParams;
  counts: StateCounts;
  /** The reader's tags, manual shelves, custom statuses and series, offered as filters. */
  tags?: Named[];
  shelves?: Named[];
  statuses?: Named[];
  seriesNames?: string[];
}) {
  const t = useTranslations("Library.toolbar");
  const tStates = useTranslations("AddBook.states");
  const tFormats = useTranslations("AddBook.formats");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(params.q);
  const [showFilters, setShowFilters] = useState(false);
  const panelId = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The URL echoes back what we pushed, often a few letters behind what is typed now.
  // Only a value we did not push (a link, the back button) replaces the box.
  const [pushed, setPushed] = useState<string[]>([]);
  const [seenQ, setSeenQ] = useState(params.q);
  if (seenQ !== params.q) {
    setSeenQ(params.q);
    const ours = pushed.indexOf(params.q);
    if (ours === -1) setText(params.q);
    else setPushed(pushed.slice(ours + 1));
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  function go(next: Partial<LibraryParams>) {
    // Any change to what is shown starts again from the first page.
    const href = libraryHref({ ...params, pages: 1, ...next });
    startTransition(() => router.replace(href, { scroll: false }));
  }

  function onSearch(value: string) {
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const q = value.trim();
      setPushed((list) => [...list, q]);
      go({ q });
    }, SEARCH_DELAY_MS);
  }

  const stateLabel = (value: ReadState | "all") =>
    `${value === "all" ? t("all") : tStates(value)} ${counts[value]}`;
  const activeSeries = params.series
    ? (seriesNames.find(
        (name) =>
          name.toLocaleLowerCase() === params.series!.toLocaleLowerCase(),
      ) ?? params.series)
    : undefined;
  const filters = [
    {
      key: "format",
      all: "allFormats",
      options: EDITION_FORMATS.map((id) => ({ id, name: tFormats(id) })),
    },
    { key: "tag", all: "allTags", options: tags },
    { key: "shelf", all: "allShelves", options: shelves },
    { key: "status", all: "allStatuses", options: statuses },
    {
      key: "series",
      all: "allSeries",
      options: seriesNames.map((name) => ({ id: name, name })),
    },
  ] as const;
  type FilterKey = (typeof filters)[number]["key"];
  const valueOf = (key: FilterKey) =>
    (key === "series" ? activeSeries : params[key]) ?? "";
  /** What is narrowed down now. A tag or shelf that is gone by now has no name to show. */
  const active = filters.flatMap(({ key, options }) => {
    const value = valueOf(key);
    if (!value) return [];
    const name = options.find((option) => option.id === value)?.name;
    return [{ key, name: name ?? (key === "series" ? value : t("unknown")) }];
  });

  return (
    <search
      aria-label={t("label")}
      aria-busy={pending}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 basis-full sm:basis-0">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            name="q"
            value={text}
            onChange={(event) => onSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && text) {
                event.preventDefault();
                onSearch("");
              }
            }}
            maxLength={100}
            autoComplete="off"
            aria-label={t("searchLabel")}
            placeholder={t("searchPlaceholder")}
            className={cn(fieldClass, "h-10 pr-10 pl-10")}
          />
          {text && (
            <button
              type="button"
              onClick={() => onSearch("")}
              aria-label={t("clearSearch")}
              className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label={
            active.length > 0
              ? t("filtersOn", { count: active.length })
              : undefined
          }
          aria-expanded={showFilters}
          aria-controls={panelId}
          onClick={() => setShowFilters((current) => !current)}
          className={cn(
            fieldClass,
            "flex h-10 w-auto items-center gap-2 text-sm",
            (showFilters || active.length > 0) && "border-amber/40",
          )}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {t("filters")}
          {active.length > 0 && (
            <span className="rounded-full bg-amber/20 px-1.5 text-xs font-semibold text-amber tabular-nums">
              {active.length}
            </span>
          )}
        </button>
        <select
          aria-label={t("sort")}
          value={params.sort}
          onChange={(event) =>
            go({ sort: event.target.value as LibraryParams["sort"] })
          }
          className={cn(
            fieldClass,
            "h-10 w-auto flex-1 appearance-auto py-0 pr-8 sm:flex-none",
          )}
        >
          {SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {sort === "added" && params.series
                ? t("sorts.series")
                : t(`sorts.${sort}`)}
            </option>
          ))}
        </select>
      </div>
      {showFilters && (
        <div
          id={panelId}
          className="grid gap-3 rounded-2xl border border-border/70 bg-card/60 p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filters.map(({ key, all, options }) =>
            options.length > 0 ? (
              <div key={key} className="flex flex-col gap-1.5 text-sm">
                <label htmlFor={`${panelId}-${key}`} className="font-medium">
                  {t(key)}
                </label>
                <select
                  id={`${panelId}-${key}`}
                  value={valueOf(key)}
                  onChange={(event) =>
                    go({ [key]: event.target.value || undefined })
                  }
                  className={cn(fieldClass, "h-10 appearance-auto py-0")}
                >
                  <option value="">{t(all)}</option>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null,
          )}
        </div>
      )}
      {active.length > 0 && (
        <ul
          aria-label={t("activeFilters")}
          className="flex flex-wrap items-center gap-2"
        >
          {active.map(({ key, name }) => (
            <li
              key={key}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-teal/40 bg-teal/15 py-1 pr-1.5 pl-3 text-xs font-medium text-teal"
            >
              <span className="truncate">
                {t("filterBadge", { kind: t(key), name })}
              </span>
              <button
                type="button"
                onClick={() => go({ [key]: undefined })}
                aria-label={t("clearFilter", { kind: key, name })}
                className="grid size-6 shrink-0 place-items-center rounded-full transition-colors hover:bg-teal/25 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ChoiceChips
        legend={t("stateLegend")}
        hideLegend
        name="library-state"
        size="sm"
        options={STATE_OPTIONS}
        value={params.state ?? "all"}
        onChange={(value) => go({ state: value === "all" ? undefined : value })}
        label={stateLabel}
      />
      <SaveSmartShelf params={params} />
    </search>
  );
}
