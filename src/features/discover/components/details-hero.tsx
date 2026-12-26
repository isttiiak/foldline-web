"use client";

import {
  ArrowUpRight,
  BookCheck,
  BookOpen,
  Bookmark,
  Check,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { fieldClass } from "@/components/form-field";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  BookCover,
  coverColours,
} from "@/features/books/components/book-cover";
import { useLanguageName } from "@/features/books/languages";
import { EDITION_FORMATS, type EditionFormat } from "@/features/books/schemas";
import { listedTitle } from "@/features/metadata/merge";
import type { BookCandidate } from "@/features/metadata/types";
import { cn } from "@/lib/utils";

import { useDateLabel } from "./discover-books";
import { ADD_STATES, type AddState, useAddBook } from "./use-add-book";

const STATE_ICONS = {
  planned: Bookmark,
  reading: BookOpen,
  finished: BookCheck,
} satisfies Record<AddState, typeof Bookmark>;

/** Choose how it is being read, and the book is on the shelf and its page opens. */
function AddPanel({
  book,
  defaultFormat,
}: {
  book: BookCandidate;
  defaultFormat: EditionFormat;
}) {
  const t = useTranslations("Discover.details");
  const tStates = useTranslations("AddBook.states");
  const tFormats = useTranslations("AddBook.formats");
  const id = useId();
  const router = useRouter();
  const { add, error } = useAddBook();
  const [format, setFormat] = useState(defaultFormat);
  const [adding, setAdding] = useState<AddState | null>(null);

  async function choose(state: AddState) {
    setAdding(state);
    const result = await add(book, format, state);
    // Still busy after success: the book's page is on its way.
    if (result) router.push(`/app/books/${result.workId}`);
    else setAdding(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <p id={`${id}-add`} className="text-sm text-muted-foreground">
        {t("addHint")}
      </p>
      <div
        role="group"
        aria-labelledby={`${id}-add`}
        className="flex flex-wrap items-center gap-2"
      >
        {ADD_STATES.map((state) => {
          const Icon = adding === state ? Loader2 : STATE_ICONS[state];
          return (
            <Button
              key={state}
              type="button"
              variant={state === "planned" ? "default" : "outline"}
              className="h-11 gap-2 rounded-xl px-4"
              disabled={adding !== null}
              onClick={() => void choose(state)}
            >
              <Icon
                className={cn("size-4", adding === state && "animate-spin")}
                aria-hidden
              />
              {tStates(state)}
            </Button>
          );
        })}
        <select
          aria-label={t("format")}
          value={format}
          disabled={adding !== null}
          onChange={(event) => setFormat(event.target.value as EditionFormat)}
          className={cn(fieldClass, "h-11 w-auto appearance-auto py-0")}
        >
          {EDITION_FORMATS.map((value) => (
            <option key={value} value={value}>
              {tFormats(value)}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="text-sm text-amber">
          {error}
        </p>
      )}
    </div>
  );
}

/** The top of a catalogue book's page: what it is, and the way onto the shelf. */
export function DetailsHero({
  book,
  shelfBookId,
  defaultFormat,
}: {
  book: BookCandidate;
  /** The reader's own page for it, when it is on the shelf. */
  shelfBookId: string | null;
  defaultFormat: EditionFormat;
}) {
  const t = useTranslations("Discover.details");
  const languageName = useLanguageName();
  const dateLabel = useDateLabel();
  const [from, to] = coverColours(book.title);
  const listed = listedTitle(book);
  const facts = [
    [
      t("firstPublished"),
      book.firstPublished ? String(book.firstPublished) : null,
    ],
    [t("publisher"), book.publisher],
    [t("published"), dateLabel(book.publishedDate)],
    [t("language"), book.language && languageName(book.language)],
    [t("pages"), book.pageCount && String(book.pageCount)],
    [t("isbn"), book.isbn13 ?? book.isbn10],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));

  return (
    <section
      aria-labelledby="details-title"
      className="relative isolate overflow-hidden rounded-3xl border bg-card/60 p-6 backdrop-blur-sm sm:p-8"
    >
      {[
        { colour: from, place: "-top-24 -left-16 opacity-30" },
        { colour: to, place: "-right-20 -bottom-28 opacity-20" },
      ].map(({ colour, place }) => (
        <div
          key={place}
          aria-hidden
          className={cn(
            "pointer-events-none absolute -z-10 size-80 rounded-full blur-3xl motion-safe:animate-drift",
            place,
          )}
          style={{
            backgroundImage: `radial-gradient(circle, ${colour}, transparent 70%)`,
          }}
        />
      ))}
      <div className="grid gap-8 md:grid-cols-[12rem_minmax(0,1fr)]">
        <div className="mx-auto w-40 enter md:mx-0 md:w-full">
          <BookCover
            src={book.coverUrl}
            title={book.title}
            author={book.authors[0]}
            sizes="(min-width: 768px) 192px, 160px"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h1
              id="details-title"
              className="text-3xl leading-tight font-semibold tracking-tight break-words sm:text-4xl"
            >
              {book.title}
            </h1>
            {listed && (
              <p className="text-base break-words text-muted-foreground italic">
                {listed}
              </p>
            )}
            {book.subtitle && (
              <p className="text-lg text-muted-foreground">{book.subtitle}</p>
            )}
            {book.authors.length > 0 && (
              <p>{t("by", { authors: book.authors.slice(0, 5).join(", ") })}</p>
            )}
          </div>

          {shelfBookId ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal/40 bg-teal/15 px-3 py-1 text-sm font-medium text-teal">
                <Check className="size-4" aria-hidden />
                {t("onShelf")}
              </span>
              <Link
                href={`/app/books/${shelfBookId}`}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "h-11 gap-2 rounded-xl px-5",
                )}
              >
                <ArrowUpRight className="size-4" aria-hidden />
                {t("openBook")}
              </Link>
            </div>
          ) : (
            <AddPanel book={book} defaultFormat={defaultFormat} />
          )}

          {facts.length > 0 && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
              {facts.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </section>
  );
}
