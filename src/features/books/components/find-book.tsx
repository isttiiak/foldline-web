"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, PenLine, Plus, Search } from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { isSearchable, searchParams } from "@/features/metadata/search";
import type { BookCandidate } from "@/features/metadata/types";
import { springs, stagger, fadeUp } from "@/lib/motion";

import { useLanguageName } from "../languages";
import {
  lookupIsbn,
  MetadataError,
  type MetadataFailure,
  searchBooks,
} from "../metadata-client";
import { parseFindInput } from "../parse-input";
import type { AddBookState } from "../schemas";
import { CopyrightScannerButton } from "../ocr/components/copyright-scanner";
import type { CopyrightPrefill } from "../ocr/parse-copyright";
import { BarcodeScannerButton } from "../scan/components/barcode-scanner";
import { isCandidateOnShelf, type ShelfKeySets } from "../shelf-match";
import { BookCover } from "./book-cover";
import {
  countFilters,
  SearchFilters,
  type SearchFilterValues,
  toBookSearch,
} from "./search-filters";

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** The ISBN in the box right now, so it can follow the reader to the by-hand form. */
function byHandIsbn(text: string): string | undefined {
  const typed = parseFindInput(text);
  return typed.kind === "isbn" ? typed.isbn13 : undefined;
}

/** A searched title in the box right now, so it can prefill the by-hand form. */
function byHandTitle(text: string): string | undefined {
  const typed = parseFindInput(text);
  return typed.kind === "search" ? typed.query : undefined;
}

function failureOf(error: unknown): MetadataFailure | null {
  if (!error) return null;
  return error instanceof MetadataError ? error.reason : "network";
}

/** A catalogue's results as cards: open one to check it, or add it in one tap. */
function ResultGrid({
  books,
  label,
  shelfKeys,
  onPick,
  onQuickAdd,
  addingKey,
}: {
  books: BookCandidate[];
  label: string;
  shelfKeys?: ShelfKeySets;
  onPick: (book: BookCandidate) => void;
  onQuickAdd?: (book: BookCandidate, cardKey: string) => void;
  /** The card being added now, if any. */
  addingKey: string | null;
}) {
  const t = useTranslations("AddBook.find");
  const languageName = useLanguageName();

  return (
    <motion.ul
      key={`${books.length}:${books[0]?.title}`}
      variants={stagger(0.04, 0)}
      initial="hidden"
      animate="show"
      className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
      aria-label={label}
    >
      {books.map((book, index) => {
        const cardKey = `${book.provider}-${index}-${book.title}`;
        const onShelf = shelfKeys ? isCandidateOnShelf(book, shelfKeys) : false;
        const busy = addingKey === cardKey;
        const volume = book.providerIds.googlebooks?.volume;
        const metaFacts = [
          book.language ? languageName(book.language) : null,
          book.pageCount && book.pageCount > 0
            ? t("pages", { count: book.pageCount })
            : null,
        ].filter(Boolean);

        return (
          <motion.li
            key={cardKey}
            variants={fadeUp}
            className="flex flex-col justify-between gap-2 rounded-2xl p-2 transition-colors hover:bg-card/70"
          >
            <button
              type="button"
              onClick={() => onPick(book)}
              className="group flex w-full press flex-col gap-2 rounded-xl text-left focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              <motion.div
                whileHover={{ y: -4, rotate: -1 }}
                transition={springs.snappy}
              >
                <BookCover
                  src={book.coverUrl}
                  title={book.title}
                  author={book.authors[0]}
                />
              </motion.div>
              <span className="line-clamp-2 leading-snug font-medium">
                {book.title}
              </span>
              <span className="line-clamp-1 text-sm text-muted-foreground">
                {[
                  book.authors.slice(0, 2).join(", "),
                  book.firstPublished ?? book.publishedDate,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {book.publisher && (
                <span className="line-clamp-1 text-xs text-muted-foreground">
                  {book.publisher}
                </span>
              )}
              {metaFacts.length > 0 && (
                <span className="line-clamp-1 text-xs text-muted-foreground">
                  {metaFacts.join(" · ")}
                </span>
              )}
            </button>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {onShelf ? (
                <span className="inline-flex w-fit items-center gap-1 rounded-full border border-teal/40 bg-teal/15 px-2.5 py-0.5 text-xs font-medium text-teal">
                  <Check className="size-3" aria-hidden />
                  {t("onShelf")}
                </span>
              ) : (
                onQuickAdd && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={addingKey !== null}
                    aria-label={t("quickAddLabel", { title: book.title })}
                    onClick={() => onQuickAdd(book, cardKey)}
                    className="h-8 gap-1 rounded-lg px-2.5 text-xs"
                  >
                    {busy ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    ) : (
                      <Plus className="size-3.5" aria-hidden />
                    )}
                    <span>{busy ? t("quickAdding") : t("quickAdd")}</span>
                  </Button>
                )
              )}
              {book.provider === "googlebooks" && volume && (
                <a
                  href={`https://books.google.com/books?id=${encodeURIComponent(volume)}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("onGoogleLabel", { title: book.title })}
                  className="rounded-lg px-1 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  {t("onGoogle")}
                </a>
              )}
            </div>
          </motion.li>
        );
      })}
    </motion.ul>
  );
}

/** One box for a title, an author, an ISBN or a book link; then pick a match. */
export function FindBook({
  text,
  onTextChange,
  filters,
  onFiltersChange,
  onPick,
  shelfKeys,
  onQuickAdd,
}: {
  text: string;
  onTextChange: (text: string) => void;
  filters: SearchFilterValues;
  onFiltersChange: (filters: SearchFilterValues) => void;
  /** `prefill` carries an ISBN or title the reader typed when switching to "Add by hand". */
  onPick: (
    candidate: BookCandidate | null,
    prefill?: { isbn?: string; title?: string; copyright?: CopyrightPrefill },
  ) => void;
  shelfKeys?: ShelfKeySets;
  onQuickAdd?: (candidate: BookCandidate) => Promise<AddBookState>;
}) {
  const t = useTranslations("AddBook.find");
  const tForm = useTranslations("AddBook.form");
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [quickAddingKey, setQuickAddingKey] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);
  const intent = parseFindInput(useDebounced(text, 350));
  const wanted = toBookSearch(
    intent.kind === "search" ? intent.query : "",
    useDebounced(filters, 350),
  );
  // The filters can also search on their own, with nothing in the box.
  const searching =
    (intent.kind === "search" || intent.kind === "empty") &&
    isSearchable(wanted);

  const search = useQuery({
    queryKey: [
      "metadata",
      "search",
      searchParams(wanted).toString().toLowerCase(),
    ],
    queryFn: ({ signal }) => searchBooks(wanted, signal),
    enabled: searching,
  });
  const isbn = useQuery({
    queryKey: ["metadata", "isbn", intent.kind === "isbn" ? intent.isbn13 : ""],
    queryFn: ({ signal }) =>
      lookupIsbn(intent.kind === "isbn" ? intent.isbn13 : "", signal),
    enabled: intent.kind === "isbn",
  });

  const active = intent.kind === "isbn" ? isbn : searching ? search : null;
  const loading = active?.isFetching ?? false;
  const results: BookCandidate[] =
    intent.kind === "isbn"
      ? isbn.data
        ? [isbn.data]
        : []
      : searching
        ? (search.data ?? [])
        : [];
  const fromGoogle = results.filter((book) => book.provider === "googlebooks");
  const fromLibrary = results.filter((book) => book.provider !== "googlebooks");
  const failure = failureOf(active?.error);

  let message: string | null = null;
  if (intent.kind === "invalidIsbn") message = t("invalidIsbn");
  else if (intent.kind === "unsupportedUrl") message = t("unsupportedUrl");
  else if (failure) message = t(`errors.${failure}`);
  else if (active?.isSuccess && results.length === 0) {
    message =
      searching && countFilters(filters) > 0
        ? t("noFilteredResults")
        : t("noResults");
  }

  function quickAdd(book: BookCandidate, cardKey: string) {
    setQuickError(null);
    setQuickAddingKey(cardKey);
    void onQuickAdd?.(book)
      .then((result) => {
        if (result.status === "duplicate") {
          setQuickError(tForm("duplicate", { title: result.title }));
        } else if (result.status === "error") {
          setQuickError(tForm(`errors.${result.reason}`));
        }
      })
      .catch(() => setQuickError(t("quickAddError")))
      .finally(() => setQuickAddingKey(null));
  }

  const grid = (books: BookCandidate[], label: string) => (
    <ResultGrid
      books={books}
      label={label}
      shelfKeys={shelfKeys}
      onPick={onPick}
      onQuickAdd={onQuickAdd && quickAdd}
      addingKey={quickAddingKey}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-q`} className="text-sm font-medium">
          {t("label")}
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            ref={inputRef}
            id={`${id}-q`}
            type="search"
            value={text}
            onChange={(event) => {
              setQuickError(null);
              onTextChange(event.target.value);
            }}
            placeholder={t("placeholder")}
            autoComplete="off"
            autoFocus
            aria-describedby={`${id}-hint`}
            className="h-14 w-full rounded-2xl border border-input bg-background/60 pr-24 pl-12 text-lg outline-none placeholder:text-muted-foreground/70 focus-visible:border-amber/60 focus-visible:ring-3 focus-visible:ring-ring/40"
          />
          <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
            {loading && (
              <Loader2
                className="mr-1 size-5 animate-spin text-amber"
                aria-hidden
              />
            )}
            <BarcodeScannerButton
              onDetected={(detected) => {
                setQuickError(null);
                onTextChange(detected);
              }}
              onFallbackToType={() => inputRef.current?.focus()}
            />
          </div>
        </div>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {t("hint")}
        </p>
      </div>

      <SearchFilters values={filters} onChange={onFiltersChange} />

      {/* Progress for screen readers; messages below announce themselves. */}
      <div aria-live="polite" className="sr-only">
        {loading
          ? t("searching")
          : !message && results.length > 0
            ? t("found", { count: results.length })
            : ""}
      </div>

      <div aria-live="polite">
        {message && (
          <p className="rounded-2xl border border-border/70 bg-card/60 px-4 py-3 text-sm text-muted-foreground">
            {message}
          </p>
        )}
        {quickError && (
          <p
            role="alert"
            className="mt-3 rounded-2xl border border-amber/30 bg-amber/10 px-4 py-3 text-sm text-amber"
          >
            {quickError}
          </p>
        )}
      </div>

      {fromLibrary.length > 0 && grid(fromLibrary, t("resultsLabel"))}

      {/* Google asks for its results to stay apart, in its order, with credit and links. */}
      {fromGoogle.length > 0 && (
        <section
          aria-labelledby={`${id}-google`}
          className="flex flex-col gap-4"
        >
          <h2
            id={`${id}-google`}
            className="text-sm font-medium text-muted-foreground"
          >
            {t("poweredByGoogle")}
          </h2>
          {grid(fromGoogle, t("googleResultsLabel"))}
        </section>
      )}

      <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">{t("byHandHint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <CopyrightScannerButton
            onScanned={(copyright) => onPick(null, { copyright })}
          />
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-10 gap-2 rounded-xl px-4"
            onClick={() =>
              onPick(null, { isbn: byHandIsbn(text), title: byHandTitle(text) })
            }
          >
            <PenLine className="size-4" aria-hidden />
            {t("byHand")}
          </Button>
        </div>
      </div>
    </div>
  );
}
