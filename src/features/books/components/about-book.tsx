"use client";

import { useTranslations } from "next-intl";

import { LongText } from "@/components/long-text";

import { useLanguageName } from "../languages";
import type { BookDetail } from "../server/queries";

/** The description and original details, when the book has any. */
export function AboutBook({ book }: { book: BookDetail }) {
  const t = useTranslations("BookDetail.about");
  const languageName = useLanguageName();

  if (!book.description && !book.originalTitle && !book.originalLanguage) {
    return null;
  }

  return (
    <section
      aria-labelledby="book-about"
      className="flex flex-col gap-4 rounded-3xl border bg-card/60 p-6 backdrop-blur-sm"
    >
      <h2 id="book-about" className="text-xl font-semibold">
        {t("title")}
      </h2>
      {book.description && <LongText text={book.description} />}
      {(book.originalTitle || book.originalLanguage) && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
          {book.originalTitle && (
            <>
              <dt className="text-muted-foreground">{t("originalTitle")}</dt>
              <dd>{book.originalTitle}</dd>
            </>
          )}
          {book.originalLanguage && (
            <>
              <dt className="text-muted-foreground">{t("originalLanguage")}</dt>
              <dd>{languageName(book.originalLanguage)}</dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
