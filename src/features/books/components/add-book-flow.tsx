"use client";

import { ArrowUpRight, BookOpen, Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { randomDesign } from "@/features/covers/designs";
import { bookKey } from "@/features/merge/duplicates";
import type { BookCandidate } from "@/features/metadata/types";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

import {
  type AddBookState,
  type EditionFormat,
  quickAddInput,
} from "../schemas";
import type { CopyrightPrefill } from "../ocr/parse-copyright";
import { addBookAction } from "../server/actions";
import { enrichEditionBackgroundAction } from "../server/detail-actions";
import { type ShelfKeys, toShelfKeySets } from "../shelf-match";
import { BookCover } from "./book-cover";
import { BookForm } from "./book-form";
import { FindBook } from "./find-book";
import { NO_FILTERS } from "./search-filters";

type Step =
  | { name: "find" }
  | {
      name: "form";
      candidate: BookCandidate | null;
      isbn?: string;
      title?: string;
      copyright?: CopyrightPrefill;
    }
  | {
      name: "added";
      result: Extract<AddBookState, { status: "added" }>;
      candidate: BookCandidate | null;
    };

const stepMotion = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: springs.gentle,
};

/** A small celebration: the new book drops onto a shelf and settles. */
function Added({
  result,
  candidate,
  onAnother,
}: {
  result: Extract<AddBookState, { status: "added" }>;
  candidate: BookCandidate | null;
  onAnother: () => void;
}) {
  const t = useTranslations("AddBook.added");

  return (
    <div className="flex flex-col items-center gap-8 py-6 text-center">
      <div aria-hidden className="flex flex-col items-center">
        <motion.div
          className="w-28"
          initial={{ y: -60, rotate: -8, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          transition={{ ...springs.bouncy, delay: 0.1 }}
        >
          <BookCover
            src={candidate?.coverUrl ?? null}
            title={result.title}
            author={candidate?.authors[0]}
            sizes="112px"
          />
        </motion.div>
        <motion.div
          className="mt-2 h-2 w-48 rounded-full bg-gradient-to-r from-transparent via-amber/50 to-transparent"
          initial={{ scaleX: 0.4, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ ...springs.gentle, delay: 0.25 }}
        />
      </div>
      <div className="flex max-w-md flex-col gap-2">
        <h2 className="text-2xl font-semibold">
          {t("title", { title: result.title })}
        </h2>
        <p className="text-muted-foreground">{t("body")}</p>
        {!result.coverSaved && (
          <p className="text-sm text-amber">{t("coverNotSaved")}</p>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          href={`/app/books/${result.workId}`}
          className={cn(
            buttonVariants({ size: "lg" }),
            "h-11 gap-2 rounded-xl px-5",
          )}
        >
          <ArrowUpRight className="size-4" aria-hidden />
          {t("openBook")}
        </Link>
        <Link
          href="/app"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-11 gap-2 rounded-xl px-5",
          )}
        >
          <BookOpen className="size-4" aria-hidden />
          {t("seeShelf")}
        </Link>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 gap-2 rounded-xl px-5"
          onClick={onAnother}
        >
          <Plus className="size-4" aria-hidden />
          {t("another")}
        </Button>
      </div>
    </div>
  );
}

const EMPTY_SHELF_KEYS: ShelfKeys = { isbns: [], keys: [] };

/** Find -> check and complete -> added. */
export function AddBookFlow({
  shared = null,
  defaultFormat = "paperback",
  shelfKeys = EMPTY_SHELF_KEYS,
}: {
  shared?: string | null;
  defaultFormat?: EditionFormat;
  shelfKeys?: ShelfKeys;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: "find" });
  // A shared book fills the box once; kept across Back and cleared on "Add another".
  const [query, setQuery] = useState(shared ?? "");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [addedKeys, setAddedKeys] = useState<ShelfKeys>(EMPTY_SHELF_KEYS);

  const combinedShelfKeys = useMemo(
    () =>
      toShelfKeySets({
        isbns: [...shelfKeys.isbns, ...addedKeys.isbns],
        keys: [...shelfKeys.keys, ...addedKeys.keys],
      }),
    [shelfKeys, addedKeys],
  );

  function recordAdded(
    title: string,
    firstAuthor: string | undefined,
    isbn: string | null | undefined,
  ) {
    const key = bookKey(title, firstAuthor);
    if (!key && !isbn) return;
    setAddedKeys((current) => ({
      isbns: isbn ? [...current.isbns, isbn] : current.isbns,
      keys: key ? [...current.keys, key] : current.keys,
    }));
  }

  function finishAdded(
    result: Extract<AddBookState, { status: "added" }>,
    candidate: BookCandidate | null,
    meta?: { firstAuthor?: string; isbn?: string | null },
  ) {
    recordAdded(
      result.title,
      meta?.firstAuthor ?? candidate?.authors[0],
      meta?.isbn ?? candidate?.isbn13 ?? null,
    );
    if (result.enrichEditionId) {
      void enrichEditionBackgroundAction(result.enrichEditionId)
        .then((enriched) => {
          if (enriched.changed) router.refresh();
        })
        .catch(() => {});
    }
    setStep({ name: "added", result, candidate });
  }

  async function handleQuickAdd(
    candidate: BookCandidate,
  ): Promise<AddBookState> {
    const input = quickAddInput(candidate, defaultFormat, randomDesign());
    const payload = new FormData();
    payload.set("book", JSON.stringify(input));
    const result = await addBookAction({ status: "idle" }, payload);
    if (result.status === "added") {
      finishAdded(result, candidate, {
        firstAuthor: candidate.authors[0],
        isbn: input.isbn || null,
      });
    }
    return result;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {step.name === "find" && (
        <motion.div key="find" {...stepMotion}>
          <FindBook
            text={query}
            onTextChange={setQuery}
            filters={filters}
            onFiltersChange={setFilters}
            shelfKeys={combinedShelfKeys}
            onQuickAdd={handleQuickAdd}
            onPick={(candidate, prefill) =>
              setStep({
                name: "form",
                candidate,
                isbn: prefill?.isbn,
                title: prefill?.title,
                copyright: prefill?.copyright,
              })
            }
          />
        </motion.div>
      )}
      {step.name === "form" && (
        <motion.div key="form" {...stepMotion}>
          <BookForm
            candidate={step.candidate}
            isbn={step.isbn}
            initialTitle={step.title}
            prefill={step.copyright}
            defaultFormat={defaultFormat}
            onBack={() => setStep({ name: "find" })}
            onDone={(result, meta) => finishAdded(result, step.candidate, meta)}
          />
        </motion.div>
      )}
      {step.name === "added" && (
        <motion.div key="added" {...stepMotion}>
          <Added
            result={step.result}
            candidate={step.candidate}
            onAnother={() => {
              setQuery("");
              setFilters(NO_FILTERS);
              setStep({ name: "find" });
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
