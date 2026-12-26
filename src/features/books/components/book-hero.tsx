"use client";

import { motion } from "motion/react";
import {
  Combine,
  Ellipsis,
  Image as ImageIcon,
  Info,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { detailsHref } from "@/features/discover/links";
import { libraryHref } from "@/features/library/query";
import { MergeBookDialog } from "@/features/merge/components/merge-book-dialog";
import { PhotocardDialog } from "@/features/photocards/components/photocard-dialog";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { useLanguageName } from "../languages";
import type { ReadState } from "../schemas";
import { STATE_BADGES } from "../state-badges";
import type { BookDetail, BookEdition } from "../server/queries";
import { BookCover, coverColours } from "./book-cover";
import { DeleteBookDialog } from "./delete-book-dialog";
import { WorkSheet } from "./work-sheet";

/** The top of a book page: its cover, who wrote it, and where it sits. */
export function BookHero({
  book,
  edition,
  state,
  fraction,
  rating = null,
  finishedOn = null,
}: {
  book: BookDetail;
  /** The edition being read (or the first one). */
  edition: BookEdition | null;
  state: ReadState | null;
  fraction: number | null;
  rating?: number | null;
  finishedOn?: string | null;
}) {
  const t = useTranslations("BookDetail.hero");
  const tStates = useTranslations("AddBook.states");
  const tFormats = useTranslations("AddBook.formats");
  const languageName = useLanguageName();
  const [editing, setEditing] = useState(false);
  const [sharingCard, setSharingCard] = useState(false);
  const [asking, setAsking] = useState<"merge" | "delete" | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const tMerge = useTranslations("Merge");
  const tDelete = useTranslations("BookDetail.delete");
  const [from, to] = coverColours(book.title);
  const primary =
    book.editions.find((e) => e.id === edition?.id) ?? book.editions[0];
  // Another edition's cover stands in only if this one has no say in the matter.
  const covered =
    primary?.coverSrc || primary?.designChosen
      ? primary
      : book.editions.find((e) => e.coverSrc);
  const cover = covered?.coverSrc ?? null;
  // What the catalogue says about it and its author, for a book that came from there.
  const details = detailsHref(
    primary?.openLibrary.work
      ? primary.openLibrary
      : (book.editions.find((e) => e.openLibrary.work)?.openLibrary ?? {}),
  );

  const facts = [
    edition && tFormats(edition.format),
    edition?.pageCount && t("pages", { count: edition.pageCount }),
    edition?.durationMinutes &&
      t("duration", {
        hours: Math.floor(edition.durationMinutes / 60),
        minutes: edition.durationMinutes % 60,
      }),
    edition?.language && languageName(edition.language),
    edition?.publishedDate,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <section
      aria-labelledby="book-title"
      className="relative isolate overflow-hidden rounded-3xl border bg-card/60 p-6 backdrop-blur-sm sm:p-8"
    >
      {/* A soft glow in the book's own colours. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -left-16 -z-10 size-80 rounded-full opacity-30 blur-3xl motion-safe:animate-drift"
        style={{
          backgroundImage: `radial-gradient(circle, ${from}, transparent 70%)`,
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -bottom-28 -z-10 size-80 rounded-full opacity-20 blur-3xl motion-safe:animate-drift-slow"
        style={{
          backgroundImage: `radial-gradient(circle, ${to}, transparent 70%)`,
        }}
      />

      <div className="grid gap-8 md:grid-cols-[12rem_minmax(0,1fr)] md:items-end">
        <motion.div
          whileHover={{ rotate: -2, y: -4 }}
          transition={springs.snappy}
          className="mx-auto w-40 enter md:mx-0 md:w-full"
        >
          <BookCover
            src={cover}
            design={primary?.coverDesign}
            title={book.title}
            author={book.authors[0]}
            sizes="(min-width: 768px) 192px, 160px"
            className="shadow-[0_24px_48px_-20px_rgb(0_0_0/0.8)]"
          />
        </motion.div>

        <div
          className="flex enter flex-col gap-4"
          style={{ "--enter-delay": "80ms" } as React.CSSProperties}
        >
          {book.seriesName && (
            <Link
              href={libraryHref({ series: book.seriesName })}
              title={t("viewSeries", { series: book.seriesName })}
              className="inline-flex w-fit press items-center rounded-full bg-teal/15 px-3 py-1 text-xs font-medium text-teal transition-colors hover:bg-teal/25 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              {book.seriesPosition !== null
                ? t("seriesWithPosition", {
                    series: book.seriesName,
                    position: book.seriesPosition,
                  })
                : book.seriesName}
            </Link>
          )}
          <div className="flex flex-col gap-1.5">
            <h1
              id="book-title"
              className="text-3xl leading-tight font-semibold tracking-tight break-words sm:text-4xl"
            >
              {book.title}
            </h1>
            {book.titleRomanized && (
              <p lang="en" className="text-base text-muted-foreground italic">
                {book.titleRomanized}
              </p>
            )}
            {book.subtitle && (
              <p className="text-lg text-muted-foreground">{book.subtitle}</p>
            )}
          </div>
          {(book.authors.length > 0 || book.translators.length > 0) && (
            <div className="flex flex-col gap-0.5">
              {book.authors.length > 0 && (
                <p className="text-base">
                  {t("by", { authors: book.authors.join(", ") })}
                </p>
              )}
              {book.translators.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {t("translatedBy", { name: book.translators.join(", ") })}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {state && (
              <span
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium",
                  STATE_BADGES[state],
                )}
              >
                {tStates(state)}
                {state === "reading" &&
                  fraction !== null &&
                  ` · ${Math.round(fraction * 100)}%`}
              </span>
            )}
            {facts.map((fact) => (
              <span
                key={fact}
                className="rounded-full border border-border bg-background/50 px-3 py-1 text-xs text-muted-foreground"
              >
                {fact}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="outline"
              className="h-10 gap-2 rounded-xl px-4"
              onClick={() => setEditing(true)}
            >
              <Pencil className="size-4" aria-hidden />
              {t("edit")}
            </Button>
            <Button
              variant="outline"
              className="h-10 gap-2 rounded-xl px-4"
              onClick={() => setSharingCard(true)}
            >
              <ImageIcon className="size-4 text-amber" aria-hidden />
              {t("shareCard")}
            </Button>
            {details && (
              <Link
                href={details}
                prefetch={false}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-10 gap-2 rounded-xl px-4",
                )}
              >
                <Info className="size-4 text-teal" aria-hidden />
                {t("details")}
              </Link>
            )}
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    ref={moreRef}
                    variant="ghost"
                    className="h-10 gap-2 rounded-xl px-4 text-muted-foreground"
                  />
                }
              >
                <Ellipsis className="size-4" aria-hidden />
                {t("more")}
              </MenuTrigger>
              <MenuContent>
                <MenuItem onClick={() => setAsking("merge")}>
                  <Combine className="size-4" aria-hidden />
                  {tMerge("open")}
                </MenuItem>
                <MenuItem tone="danger" onClick={() => setAsking("delete")}>
                  <Trash2 className="size-4" aria-hidden />
                  {tDelete("open")}
                </MenuItem>
              </MenuContent>
            </Menu>
          </div>
        </div>
      </div>
      <MergeBookDialog
        workId={book.id}
        title={book.title}
        authors={book.authors}
        open={asking === "merge"}
        onOpenChange={(open) => setAsking(open ? "merge" : null)}
        returnTo={moreRef}
      />
      <DeleteBookDialog
        workId={book.id}
        title={book.title}
        open={asking === "delete"}
        onOpenChange={(open) => setAsking(open ? "delete" : null)}
        returnTo={moreRef}
      />
      <WorkSheet book={book} open={editing} onOpenChange={setEditing} />
      <PhotocardDialog
        open={sharingCard}
        onOpenChange={setSharingCard}
        payload={{
          kind: "book",
          book: {
            title: book.title,
            titleRomanized: book.titleRomanized,
            authors: book.authors,
            coverUrl: covered?.cardCoverSrc ?? null,
            rating,
            finishedOn,
          },
        }}
      />
    </section>
  );
}
