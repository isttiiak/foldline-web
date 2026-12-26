import { ArrowUpRight, UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ImageOr } from "@/components/image-or";
import { LongText } from "@/components/long-text";
import type { EditionFormat } from "@/features/books/schemas";
import type { ShelfEntries } from "@/features/books/shelf-match";

import { authorDetails, moreByAuthor } from "../server/catalogue";
import { DiscoverBooks } from "./discover-books";

/** Who wrote it, as far as the catalogue knows, and what else they wrote. */
export async function AuthorSection({
  authorId,
  shownAs,
  language,
  workId,
  entries,
  defaultFormat,
}: {
  authorId: string;
  /** The name as the book gives it (perhaps in another script). */
  shownAs: string | undefined;
  language: string | null;
  workId: string;
  entries: ShelfEntries;
  defaultFormat: EditionFormat;
}) {
  const [t, author, books] = await Promise.all([
    getTranslations("Discover.author"),
    authorDetails(authorId),
    moreByAuthor(authorId, language, workId),
  ]);
  if (!author && books.length === 0) return null;
  const name = shownAs ?? author?.name;
  if (!name) return null;
  const years = [
    author?.born && t("born", { date: author.born }),
    author?.died && t("died", { date: author.died }),
  ].filter(Boolean);

  return (
    <section
      aria-labelledby={`author-${authorId}`}
      className="flex min-w-0 flex-col gap-6 rounded-3xl border bg-card/60 p-6 backdrop-blur-sm"
    >
      <div className="flex flex-col gap-5 sm:flex-row">
        <div className="relative flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-muted/50 text-muted-foreground">
          <UserRound className="size-8" aria-hidden />
          {author?.photoUrl && (
            <ImageOr
              src={author.photoUrl}
              fill
              sizes="96px"
              className="object-cover"
              fallback={null}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h2
              id={`author-${authorId}`}
              className="text-xl font-semibold break-words"
            >
              {t("title", { name })}
            </h2>
            {author && author.name !== name && (
              <p className="text-sm text-muted-foreground italic">
                {author.name}
              </p>
            )}
            {years.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {years.join(" · ")}
              </p>
            )}
          </div>
          {author?.bio ? (
            <LongText text={author.bio} />
          ) : (
            <p className="text-sm text-muted-foreground">{t("noBio")}</p>
          )}
          {author?.wikipediaUrl && (
            <a
              href={author.wikipediaUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-fit items-center gap-1 rounded-lg text-sm text-amber hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              {t("wikipedia")}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </a>
          )}
        </div>
      </div>
      {books.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="font-medium">{t("more", { name })}</h3>
          <DiscoverBooks
            books={books}
            label={t("more", { name })}
            layout="strip"
            entries={entries}
            defaultFormat={defaultFormat}
          />
        </div>
      )}
    </section>
  );
}
