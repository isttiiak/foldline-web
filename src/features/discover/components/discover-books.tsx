"use client";

import { Check, Loader2, Plus } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { BookCover } from "@/features/books/components/book-cover";
import type { EditionFormat } from "@/features/books/schemas";
import { type ShelfEntries, shelfFinder } from "@/features/books/shelf-match";
import type { BookCandidate } from "@/features/metadata/types";
import { cn } from "@/lib/utils";

import { candidateHref } from "../links";
import { publishedOn } from "../published";
import { useAddBook } from "./use-add-book";

/** "2027-01-12" as "Jan 12, 2027", and only as exact as the catalogue is. */
export function useDateLabel() {
  const format = useFormatter();
  return (published: string | null) => {
    const on = publishedOn(published);
    if (!on || on.length === 4) return on ?? published;
    const [year, month, day] = on.split("-").map(Number);
    return format.dateTime(new Date(Date.UTC(year!, month! - 1, day ?? 1)), {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      ...(day && { day: "numeric" }),
    });
  };
}

const linkClass =
  "focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none";

/**
 * Books as covers, in a strip to scroll sideways or a grid. A cover opens the book's
 * details, or the reader's own page for it when it is on the shelf already.
 */
export function DiscoverBooks({
  books,
  label,
  layout,
  entries,
  defaultFormat,
  showDates = false,
}: {
  books: BookCandidate[];
  label: string;
  layout: "strip" | "grid";
  entries: ShelfEntries;
  defaultFormat: EditionFormat;
  /** Say when each book comes out, for books that are not out yet. */
  showDates?: boolean;
}) {
  const t = useTranslations("Discover.card");
  const dateLabel = useDateLabel();
  const { add, error } = useAddBook();
  const onShelf = useMemo(() => shelfFinder(entries), [entries]);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<ReadonlyMap<string, string>>(new Map());

  async function want(book: BookCandidate, href: string) {
    setAdding(href);
    const result = await add(book, defaultFormat, "planned");
    if (result) {
      setAdded((current) => new Map(current).set(href, result.workId));
    }
    setAdding(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <ul
        aria-label={label}
        className={
          layout === "strip"
            ? "-mx-2 flex snap-x scroll-px-2 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] gap-2 overflow-x-auto px-2 pt-2 pb-3"
            : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        }
      >
        {books.map((book) => {
          const details = candidateHref(book);
          if (!details) return null;
          const shelfId = added.get(details) ?? onShelf(book);
          return (
            <li
              key={details}
              className={cn(
                "flex flex-col justify-between gap-2 rounded-2xl p-2 transition-colors hover:bg-card/70",
                layout === "strip" && "w-36 shrink-0 snap-start sm:w-40",
              )}
            >
              <Link
                href={shelfId ? `/app/books/${shelfId}` : details}
                // Details come from the catalogue: fetched when asked for, not before.
                prefetch={false}
                className={cn(
                  "group flex press flex-col gap-2 rounded-xl",
                  linkClass,
                )}
              >
                <span className="block transition-transform duration-300 group-hover:-translate-y-1 group-hover:-rotate-1 motion-reduce:transform-none">
                  <BookCover
                    src={book.coverUrl}
                    title={book.title}
                    author={book.authors[0]}
                    sizes="160px"
                  />
                </span>
                <span className="line-clamp-2 leading-snug font-medium break-words">
                  {book.title}
                </span>
                <span className="line-clamp-2 text-sm break-words text-muted-foreground">
                  {[
                    book.authors[0],
                    showDates
                      ? dateLabel(book.publishedDate)
                      : book.firstPublished || null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </Link>
              {shelfId ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="inline-flex items-center gap-1 rounded-full border border-teal/40 bg-teal/15 px-2 py-0.5 text-xs font-medium text-teal">
                    <Check className="size-3" aria-hidden />
                    {t("onShelf")}
                  </span>
                  <Link
                    href={details}
                    prefetch={false}
                    aria-label={t("detailsLabel", { title: book.title })}
                    className={cn(
                      "rounded-lg text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground",
                      linkClass,
                    )}
                  >
                    {t("details")}
                  </Link>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={adding !== null}
                  aria-label={t("wantLabel", { title: book.title })}
                  onClick={() => void want(book, details)}
                  className="h-8 w-fit gap-1 rounded-lg px-2.5 text-xs"
                >
                  {adding === details ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Plus className="size-3.5" aria-hidden />
                  )}
                  {t("want")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-amber/30 bg-amber/10 px-4 py-3 text-sm text-amber"
        >
          {error}
        </p>
      )}
    </div>
  );
}
