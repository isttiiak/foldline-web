"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Check, Plus } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { BookCover } from "@/features/books/components/book-cover";
import { STATE_BADGES } from "@/features/books/state-badges";
import { LogProgress } from "@/features/progress/components/log-progress";
import { FinishMoment } from "@/features/reads/components/finish-moment";
import { updateReadAction } from "@/features/reads/server/actions";
import { datesForState } from "@/features/reads/transitions";
import { localToday } from "@/lib/dates";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

import type { ShelfBook } from "../server/queries";
import type { ShelfView } from "../view";

/** Choosing books for a bulk change: cards become toggles instead of links. */
export type ShelfSelection = {
  selected: Set<string>;
  toggle: (id: string) => void;
};

/** The reader's books in a grid or compact list: cover, title, author, state, and quick progress logging. */
export function ShelfGrid({
  books,
  view = "grid",
  selection,
}: {
  books: ShelfBook[];
  view?: ShelfView;
  selection?: ShelfSelection;
}) {
  const t = useTranslations("Shelf");
  const tStates = useTranslations("AddBook.states");
  const [logging, setLogging] = useState<ShelfBook | null>(null);
  const [finishingBook, setFinishingBook] = useState<ShelfBook | null>(null);
  const [finishError, setFinishError] = useState<string | null>(null);

  const activeBook = logging
    ? (books.find((book) => book.id === logging.id) ?? logging)
    : null;

  function openLog(book: ShelfBook) {
    setFinishError(null);
    setLogging(book);
  }

  async function handleFinish(book: ShelfBook) {
    if (!book.readId) return;
    setFinishError(null);
    const dates = datesForState(
      {
        started_on: book.startedOn,
        finished_on: null,
        stopped_on: null,
      },
      "finished",
      localToday(),
    );
    const result = await updateReadAction({
      readId: book.readId,
      state: "finished",
      ...dates,
    });
    if (result.status === "error") {
      setFinishError(t("finishError"));
      return;
    }
    setLogging(null);
    setFinishingBook(book);
  }

  const seriesLabel = (book: ShelfBook) =>
    book.seriesName
      ? book.seriesPosition !== null
        ? t("seriesWithPosition", {
            series: book.seriesName,
            position: book.seriesPosition,
          })
        : book.seriesName
      : null;

  return (
    <>
      {view === "list" ? (
        <ul className="flex flex-col gap-2.5" aria-label={t("label")}>
          {books.map((book, index) => {
            const series = seriesLabel(book);
            const percent =
              book.fraction !== null ? Math.round(book.fraction * 100) : null;
            return (
              <li
                key={book.id}
                className="flex enter items-center gap-3 rounded-2xl border border-border/70 bg-card/50 p-2.5 transition-colors hover:bg-card/80 sm:gap-4 sm:px-3.5"
                style={
                  {
                    "--enter-delay": `${Math.min(index, 12) * 30}ms`,
                  } as React.CSSProperties
                }
              >
                <ItemLink
                  id={book.id}
                  title={book.title}
                  selection={selection}
                  className={listRowClass}
                >
                  <div className="relative w-10 shrink-0 sm:w-11">
                    <BookCover
                      src={book.coverSrc}
                      design={book.coverDesign}
                      title={book.title}
                      author={book.authors[0]}
                      sizes="44px"
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="line-clamp-1 leading-snug font-medium">
                      {book.title}
                    </span>
                    {book.authors.length > 0 && (
                      <span className="line-clamp-1 text-xs text-muted-foreground sm:text-sm">
                        {book.authors.join(", ")}
                      </span>
                    )}
                    {(book.state ||
                      series ||
                      (book.state === "reading" && percent !== null)) && (
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {book.state && (
                          <span
                            className={cn(
                              "w-fit rounded-full border px-2 py-0.5 text-xs font-medium",
                              STATE_BADGES[book.state],
                            )}
                          >
                            {tStates(book.state)}
                          </span>
                        )}
                        {series && (
                          <span className="line-clamp-1 text-xs text-teal">
                            {series}
                          </span>
                        )}
                        {book.state === "reading" && percent !== null && (
                          <span className="inline-flex items-center gap-1.5 text-xs text-amber">
                            <span
                              role="progressbar"
                              aria-label={t("progress")}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={percent}
                              className="inline-block h-1.5 w-14 overflow-hidden rounded-full bg-background/80 sm:w-20"
                            >
                              <span
                                className="block h-full rounded-full bg-gradient-to-r from-amber to-coral"
                                style={{ width: `${percent}%` }}
                              />
                            </span>
                            <span className="tabular-nums">{percent}%</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {selection && (
                    <SelectionBadge
                      selected={selection.selected.has(book.id)}
                    />
                  )}
                </ItemLink>
                {!selection && book.state === "reading" && book.readId && (
                  <QuickLogButton
                    title={book.title}
                    label={t("logProgress")}
                    ariaLabel={t("logProgressFor", { title: book.title })}
                    onClick={() => openLog(book)}
                    className="shrink-0"
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        // CSS entrance (starts dimmed, never hidden), so the shelf reads before hydration.
        <ul
          className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          aria-label={t("label")}
        >
          {books.map((book, index) => {
            const series = seriesLabel(book);
            return (
              <li
                key={book.id}
                className="flex enter flex-col gap-2"
                style={
                  {
                    "--enter-delay": `${Math.min(index, 12) * 40}ms`,
                  } as React.CSSProperties
                }
              >
                <ItemLink
                  id={book.id}
                  title={book.title}
                  selection={selection}
                  className={cardClass}
                >
                  <motion.div
                    whileHover={{ y: -6, rotate: -1 }}
                    transition={springs.snappy}
                    className="relative"
                  >
                    <BookCover
                      src={book.coverSrc}
                      design={book.coverDesign}
                      title={book.title}
                      author={book.authors[0]}
                    />
                    {selection && (
                      <SelectionBadge
                        selected={selection.selected.has(book.id)}
                        className="absolute top-2 right-2"
                      />
                    )}
                    {book.state === "reading" && book.fraction !== null && (
                      <span
                        role="progressbar"
                        aria-label={t("progress")}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(book.fraction * 100)}
                        className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-black/40"
                      >
                        <span
                          className="block h-full rounded-full bg-gradient-to-r from-amber to-coral"
                          style={{
                            width: `${Math.round(book.fraction * 100)}%`,
                          }}
                        />
                      </span>
                    )}
                  </motion.div>
                  <div className="flex flex-col gap-0.5">
                    <span className="line-clamp-2 leading-snug font-medium">
                      {book.title}
                    </span>
                    {book.authors.length > 0 && (
                      <span className="line-clamp-1 text-sm text-muted-foreground">
                        {book.authors.join(", ")}
                      </span>
                    )}
                    {series && (
                      <span className="line-clamp-1 text-xs text-teal">
                        {series}
                      </span>
                    )}
                    {book.state && (
                      <span
                        className={cn(
                          "mt-1 w-fit rounded-full border px-2.5 py-0.5 text-xs font-medium",
                          STATE_BADGES[book.state],
                        )}
                      >
                        {tStates(book.state)}
                      </span>
                    )}
                  </div>
                </ItemLink>
                {!selection && book.state === "reading" && book.readId && (
                  <QuickLogButton
                    title={book.title}
                    label={t("logProgress")}
                    ariaLabel={t("logProgressFor", { title: book.title })}
                    onClick={() => openLog(book)}
                    className="w-fit max-w-full"
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog.Root
        open={activeBook !== null}
        onOpenChange={(open) => {
          if (!open) {
            setLogging(null);
            setFinishError(null);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/55 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-sm motion-reduce:transition-none" />
          <Dialog.Popup
            data-slot="shelf-log-progress"
            className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border bg-popover p-4 text-popover-foreground shadow-2xl transition duration-200 outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none sm:p-6"
          >
            {activeBook && activeBook.readId && (
              <div className="flex flex-col gap-3">
                <Dialog.Title className="px-1 font-heading text-lg font-semibold">
                  {t("loggingFor", { title: activeBook.title })}
                </Dialog.Title>
                <LogProgress
                  readId={activeBook.readId}
                  format={activeBook.format}
                  pageCount={activeBook.pageCount}
                  durationMinutes={activeBook.durationMinutes}
                  last={activeBook.lastProgress}
                  finished={false}
                  onFinish={() => void handleFinish(activeBook)}
                  onClose={() => {
                    setLogging(null);
                    setFinishError(null);
                  }}
                />
                {finishError && (
                  <p role="alert" className="px-1 text-sm text-destructive">
                    {finishError}
                  </p>
                )}
              </div>
            )}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      {finishingBook && finishingBook.readId && (
        <FinishMoment
          open
          onOpenChange={(open) => {
            if (!open) setFinishingBook(null);
          }}
          kind="finished"
          title={finishingBook.title}
          readId={finishingBook.readId}
          rating={finishingBook.rating}
          reflection={finishingBook.reflection}
        />
      )}
    </>
  );
}

function SelectionBadge({
  selected,
  className,
}: {
  selected: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full border-2 shadow-md transition-colors",
        selected
          ? "border-amber bg-amber text-background"
          : "border-white/70 bg-black/40",
        className,
      )}
    >
      {selected && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}

function QuickLogButton({
  title,
  label,
  ariaLabel,
  onClick,
  className,
}: {
  title: string;
  label: string;
  ariaLabel: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
      className={cn(
        "h-8 gap-1 rounded-lg border-amber/30 bg-amber/10 px-2.5 text-xs text-amber hover:border-amber/50 hover:bg-amber/15 hover:text-amber",
        className,
      )}
    >
      <Plus className="size-3.5" aria-hidden />
      <span className="truncate">{label}</span>
    </Button>
  );
}

const cardClass =
  "flex w-full flex-col gap-2 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-4 focus-visible:ring-offset-background";

const listRowClass =
  "flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-4 focus-visible:ring-offset-background sm:gap-4";

/** A link to the book, or a toggle while books are being chosen. */
function ItemLink({
  id,
  title,
  selection,
  className,
  children,
}: {
  id: string;
  title: string;
  selection?: ShelfSelection;
  className: string;
  children: React.ReactNode;
}) {
  if (!selection) {
    return (
      <Link href={`/app/books/${id}`} className={className}>
        {children}
      </Link>
    );
  }
  const chosen = selection.selected.has(id);
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={title}
      onClick={() => selection.toggle(id)}
      className={className}
    >
      {children}
    </button>
  );
}
