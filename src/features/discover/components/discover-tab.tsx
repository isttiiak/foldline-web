"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { useInView } from "motion/react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";

import { fieldClass } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { MetadataError } from "@/features/books/metadata-client";
import type { EditionFormat } from "@/features/books/schemas";
import type { ShelfEntries } from "@/features/books/shelf-match";
import { cn } from "@/lib/utils";

import { fetchRow } from "../discover-client";
import { DISCOVER_PATH, rowHref } from "../links";
import { type Region, REGION_CODES, regionForZone } from "../regions";
import { DISCOVER_ROWS, type DiscoverRowId } from "../rows";
import { saveRegionAction } from "../server/actions";
import { DiscoverBooks } from "./discover-books";

const STRIP_BOOKS = 18;

const never = () => () => {};
const deviceRegion = () =>
  regionForZone(Intl.DateTimeFormat().resolvedOptions().timeZone);

function useRegionName(): (region: Region) => string {
  const t = useTranslations("Discover.region");
  const locale = useLocale();
  const names = useMemo(
    () => new Intl.DisplayNames([locale], { type: "region" }),
    [locale],
  );
  return (region) =>
    region === "IN-WB" ? t("westBengal") : (names.of(region) ?? region);
}

function RegionPicker({
  region,
  onChange,
}: {
  region: Region | null;
  onChange: (region: Region) => void;
}) {
  const t = useTranslations("Discover.region");
  const locale = useLocale();
  const regionName = useRegionName();
  const options = REGION_CODES.map((code) => ({
    code,
    name: regionName(code),
  })).sort((a, b) => a.name.localeCompare(b.name, locale));

  return (
    <select
      aria-label={t("label")}
      value={region ?? ""}
      onChange={(event) => onChange(event.target.value as Region)}
      className={cn(fieldClass, "h-10 w-auto max-w-full appearance-auto py-0")}
    >
      {!region && (
        <option value="" disabled>
          {t("choose")}
        </option>
      )}
      {options.map(({ code, name }) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </select>
  );
}

type Shared = { entries: ShelfEntries; defaultFormat: EditionFormat };

function DiscoverRow({
  row,
  region,
  onRegion,
  whole,
  entries,
  defaultFormat,
}: Shared & {
  row: DiscoverRowId;
  region: Region | null;
  onRegion: (region: Region) => void;
  /** The row on its own, with everything in it, instead of its first books. */
  whole: boolean;
}) {
  const t = useTranslations("Discover");
  const regionName = useRegionName();
  const ref = useRef<HTMLElement>(null);
  // Rows further down ask the catalogue only when the reader gets near them.
  const near = useInView(ref, { once: true, margin: "300px 0px" });
  const askable = row !== "region" || region !== null;
  const query = useInfiniteQuery({
    queryKey: ["metadata", "discover", row, row === "region" ? region : null],
    queryFn: ({ pageParam, signal }) =>
      fetchRow(row, region, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (page) => page.next,
    enabled: (whole || near) && askable,
    staleTime: 60 * 60 * 1000,
  });

  // The catalogue may repeat a book from one page to the next.
  const seen = new Set<string>();
  const books = (query.data?.pages ?? [])
    .flatMap((page) => page.books)
    .filter((book) => {
      const work = book.providerIds.openlibrary?.work;
      if (!work || seen.has(work)) return false;
      seen.add(work);
      return true;
    });
  const shown = whole ? books : books.slice(0, STRIP_BOOKS);
  const more = books.length > shown.length || query.hasNextPage;
  const title =
    row === "region" && region
      ? t("rows.region.titleIn", { region: regionName(region) })
      : t(`rows.${row}.title`);
  const failure =
    query.error instanceof MetadataError &&
    query.error.reason === "rate_limited"
      ? "rateLimited"
      : "busy";
  const Heading = whole ? "h2" : "h3";

  return (
    <section
      ref={ref}
      aria-labelledby={`row-${row}`}
      aria-busy={query.isFetching}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Heading id={`row-${row}`} className="text-xl font-semibold">
            {title}
          </Heading>
          <p className="text-sm text-muted-foreground">
            {t(`rows.${row}.hint`)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {row === "region" && (
            <RegionPicker region={region} onChange={onRegion} />
          )}
          {!whole && more && (
            <Link
              href={rowHref(row)}
              aria-label={t("seeAllLabel", { row: title })}
              className="inline-flex press items-center gap-1 rounded-lg text-sm text-amber hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              {t("seeAll")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>

      {shown.length > 0 ? (
        <DiscoverBooks
          books={shown}
          label={title}
          layout={whole ? "grid" : "strip"}
          entries={entries}
          defaultFormat={defaultFormat}
          showDates={row === "soon"}
        />
      ) : query.isError ? null : askable && !query.isSuccess ? (
        <div role="status" className="flex gap-4 overflow-hidden py-2">
          <span className="sr-only">{t("loading")}</span>
          {Array.from({ length: 8 }, (_, i) => (
            <div
              key={i}
              aria-hidden
              className="aspect-[2/3] w-32 shrink-0 rounded-lg bg-muted/40 motion-safe:animate-pulse sm:w-36"
            />
          ))}
        </div>
      ) : (
        askable && (
          <p className="rounded-2xl border border-border/70 bg-card/60 px-4 py-3 text-sm text-muted-foreground">
            {t("empty")}
          </p>
        )
      )}

      {query.isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card/60 px-4 py-3 text-sm text-muted-foreground"
        >
          {t(`errors.${failure}`)}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 rounded-lg px-3"
            onClick={() =>
              void (query.data ? query.fetchNextPage() : query.refetch())
            }
          >
            {t("retry")}
          </Button>
        </div>
      )}

      {whole && query.hasNextPage && !query.isError && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 gap-2 self-center rounded-xl px-5"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage && (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          )}
          {t("showMore")}
        </Button>
      )}
    </section>
  );
}

/** Rows of books to look through, or one of them in full. */
export function DiscoverTab({
  row,
  savedRegion,
  entries,
  defaultFormat,
}: Shared & {
  /** Show only this row, with everything in it. */
  row: DiscoverRowId | null;
  /** The region chosen before, or the one the reader's time zone suggests. */
  savedRegion: Region | null;
}) {
  const t = useTranslations("Discover");
  // Only the browser knows the device's zone, so the server renders without it.
  const guess = useSyncExternalStore(never, deviceRegion, () => null);
  const [chosen, setChosen] = useState<Region | null>(null);
  const [notSaved, setNotSaved] = useState(false);
  const region = chosen ?? savedRegion ?? guess;

  function changeRegion(next: Region) {
    setChosen(next);
    void saveRegionAction(next)
      .catch(() => null)
      .then((result) => setNotSaved(result?.status !== "saved"));
  }

  return (
    <div className="flex flex-col gap-10">
      {row ? (
        <Link
          href={DISCOVER_PATH}
          className="flex w-fit press items-center gap-2 rounded-lg text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("allRows")}
        </Link>
      ) : (
        <h2 className="sr-only">{t("title")}</h2>
      )}
      {(row ? [row] : DISCOVER_ROWS).map((id) => (
        <DiscoverRow
          key={id}
          row={id}
          region={region}
          onRegion={changeRegion}
          whole={row !== null}
          entries={entries}
          defaultFormat={defaultFormat}
        />
      ))}
      {notSaved && (
        <p role="alert" className="text-sm text-coral">
          {t("region.notSaved")}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {t.rich("credit", {
          link: (chunks) => (
            <a
              href="https://openlibrary.org"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4 hover:text-foreground"
            >
              {chunks}
            </a>
          ),
        })}
      </p>
    </div>
  );
}
