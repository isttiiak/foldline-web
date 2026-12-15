"use client";

import {
  ArrowLeft,
  BookOpen,
  Download,
  Heart,
  Lock,
  Quote,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useLanguageName } from "@/features/books/languages";
import { cn } from "@/lib/utils";

import type { YearLetter } from "../compute";
import { letterToMarkdown } from "../markdown";

export function YearLetterView({ letter }: { letter: YearLetter }) {
  const t = useTranslations("YearLetter");
  const tFormats = useTranslations("AddBook.formats");
  const tStats = useTranslations("Stats");
  const format = useFormatter();
  const languageName = useLanguageName();

  function downloadMarkdown() {
    const content = letterToMarkdown(letter, {
      title: (y) => t("markdown.title", { year: y }),
      opening: (y, count) => t("markdown.opening", { year: y, count }),
      emptyYear: (y) => t("markdown.emptyYear", { year: y }),
      summaryHeading: t("markdown.summaryHeading"),
      pagesLine: (pages, books) =>
        t("markdown.pagesLine", {
          pages: format.number(pages),
          books,
        }),
      listeningLine: (hours, minutes, books) =>
        t("markdown.listeningLine", { hours, minutes, books }),
      formatsHeading: t("markdown.formatsHeading"),
      formatName: (f) => tFormats(f),
      languagesHeading: t("markdown.languagesHeading"),
      languageName: (code) =>
        code ? languageName(code) : tStats("unknownLanguage"),
      booksHeading: t("markdown.booksHeading"),
      reflectionsHeading: t("markdown.reflectionsHeading"),
      highlightsHeading: t("markdown.highlightsHeading"),
      by: (authors) => t("by", { authors }),
      closing: t("markdown.closing"),
    });

    const blob = new Blob([content], { type: "text/markdown; charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `foldline-letter-${letter.year}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const hours = Math.floor(letter.listening.minutes / 60);
  const mins = letter.listening.minutes % 60;

  return (
    <div className="flex flex-1 flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href={`/app/stats?year=${letter.year}`}
          className="flex w-fit press items-center gap-2 rounded-lg text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("backToStats")}
        </Link>

        <Button
          type="button"
          variant="outline"
          onClick={downloadMarkdown}
          className="h-10 gap-2 rounded-xl px-4"
        >
          <Download className="size-4" aria-hidden />
          {t("download")}
        </Button>
      </div>

      <article className="relative isolate flex flex-col gap-8 overflow-hidden rounded-3xl border bg-card/70 p-6 backdrop-blur-sm sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-24 -z-10 size-72 rounded-full opacity-20 blur-3xl"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--amber), transparent 70%)",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-24 -z-10 size-72 rounded-full opacity-15 blur-3xl"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--teal), transparent 70%)",
          }}
        />

        <header className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/50 px-3 py-1 text-xs text-muted-foreground">
              <Lock className="size-3.5 text-teal" aria-hidden />
              {t("privateBadge")}
            </span>

            {letter.availableYears.length > 1 && (
              <nav
                aria-label={t("yearPicker")}
                className="flex flex-wrap gap-1.5"
              >
                {letter.availableYears.map((y) => (
                  <Link
                    key={y}
                    href={`/app/stats/letter?year=${y}`}
                    aria-current={y === letter.year ? "page" : undefined}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                      y === letter.year
                        ? "border-amber/50 bg-amber/15 text-amber"
                        : "border-border bg-background/40 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {y}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            <span className="text-sunrise">
              {t("title", { year: letter.year })}
            </span>
          </h1>

          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            {letter.booksFinished === 0 && letter.highlights.length === 0
              ? t("emptyBody", { year: letter.year })
              : t("opening", {
                  year: letter.year,
                  count: letter.booksFinished,
                })}
          </p>
        </header>

        {(letter.booksFinished > 0 || letter.highlights.length > 0) && (
          <>
            <section
              aria-label={t("numbersLabel")}
              className="grid gap-4 sm:grid-cols-3"
            >
              <div className="rounded-2xl border border-border/70 bg-background/40 p-4">
                <p className="text-3xl font-semibold text-amber tabular-nums">
                  {format.number(letter.booksFinished)}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("metrics.books", { count: letter.booksFinished })}
                </p>
              </div>

              <div className="rounded-2xl border border-border/70 bg-background/40 p-4">
                <p className="text-3xl font-semibold text-teal tabular-nums">
                  {format.number(letter.pagesRead.total)}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("metrics.pages", { books: letter.pagesRead.books })}
                </p>
              </div>

              <div className="rounded-2xl border border-border/70 bg-background/40 p-4">
                <p className="text-3xl font-semibold text-coral tabular-nums">
                  {letter.listening.minutes > 0
                    ? t("metrics.timeValue", { hours, minutes: mins })
                    : "0m"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("metrics.listening", { books: letter.listening.books })}
                </p>
              </div>
            </section>

            {(letter.formats.length > 0 || letter.languages.length > 0) && (
              <section className="grid gap-6 sm:grid-cols-2">
                {letter.formats.length > 0 && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/40 p-5">
                    <h2 className="text-base font-semibold">
                      {t("formatsTitle")}
                    </h2>
                    <ul className="flex flex-wrap gap-2">
                      {letter.formats.map((item) => (
                        <li
                          key={item.key}
                          className="rounded-full border border-border bg-card px-3 py-1 text-sm"
                        >
                          {tFormats(item.key)} · {item.count}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {letter.languages.length > 0 && (
                  <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/40 p-5">
                    <h2 className="text-base font-semibold">
                      {t("languagesTitle")}
                    </h2>
                    <ul className="flex flex-wrap gap-2">
                      {letter.languages.map((item) => (
                        <li
                          key={item.key ?? "unknown"}
                          className="rounded-full border border-border bg-card px-3 py-1 text-sm"
                        >
                          {item.key
                            ? languageName(item.key)
                            : tStats("unknownLanguage")}{" "}
                          · {item.count}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {letter.books.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <BookOpen className="size-5 text-amber" aria-hidden />
                  {t("booksTitle")}
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {letter.books.map((book, idx) => (
                    <li
                      key={`${book.workId}-${book.finishedOn}-${idx}`}
                      className="flex flex-col gap-1 rounded-2xl border border-border/70 bg-background/40 p-4"
                    >
                      <Link
                        href={`/app/books/${book.workId}`}
                        className="font-heading font-semibold break-words hover:text-amber focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                      >
                        {book.title}
                      </Link>
                      {book.authors.length > 0 && (
                        <span className="text-sm text-muted-foreground">
                          {t("by", { authors: book.authors.join(", ") })}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {format.dateTime(
                          new Date(`${book.finishedOn}T00:00:00`),
                          { dateStyle: "medium" },
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {letter.reflections.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <Sparkles className="size-5 text-coral" aria-hidden />
                  {t("reflectionsTitle")}
                </h2>
                <ul className="flex flex-col gap-4">
                  {letter.reflections.map((item, idx) => (
                    <li
                      key={`${item.workId}-${idx}`}
                      className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-background/40 p-5"
                    >
                      <Link
                        href={`/app/books/${item.workId}`}
                        className="font-heading text-base font-semibold hover:text-amber"
                      >
                        {item.title}
                      </Link>
                      <blockquote className="border-l-2 border-coral/60 pl-4 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
                        {item.reflection}
                      </blockquote>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {letter.highlights.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <Quote className="size-5 text-teal" aria-hidden />
                  {t("highlightsTitle", { year: letter.year })}
                </h2>
                <ul className="flex flex-col gap-4">
                  {letter.highlights.slice(0, 12).map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-background/40 p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/app/books/${item.workId}`}
                          className="font-heading text-base font-semibold hover:text-amber"
                        >
                          {item.bookTitle}
                        </Link>
                        {item.favourite && (
                          <Heart
                            className="size-4 fill-rose text-rose"
                            aria-label={t("favourite")}
                          />
                        )}
                      </div>
                      {item.text && (
                        <blockquote className="border-l-2 border-amber/60 pl-4 font-heading text-base leading-relaxed whitespace-pre-wrap">
                          {item.text}
                        </blockquote>
                      )}
                      {item.note && (
                        <p className="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
                          {item.note}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        <footer className="border-t border-border/70 pt-5 text-sm text-muted-foreground">
          {t("closing")}
        </footer>
      </article>
    </div>
  );
}
