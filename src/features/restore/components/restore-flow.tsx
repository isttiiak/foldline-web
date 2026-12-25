"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  ArchiveRestore,
  FileUp,
  Library,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { Sparks } from "@/components/motion/sparks";
import { Button, buttonVariants } from "@/components/ui/button";
import { getImportKeysAction } from "@/features/importers/server/actions";
import { PALETTE_BOOKS_KEY } from "@/features/palette/components/command-palette";
import { undoAction } from "@/features/undo/server/actions";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { booksToRestore } from "../bundles";
import { type FileBook, readRestoreFile, type RestoreFile } from "../file";
import { type RestoreOutcome, runRestore } from "../run";
import { RESTORE_LIMITS } from "../schemas";
import {
  restoreBooksAction,
  restoreExtrasAction,
  restoreSetupAction,
} from "../server/actions";
import { RestorePhotos } from "./restore-photos";

type Loaded = { name: string; file: RestoreFile; books: FileBook[] };

type Stage =
  | { kind: "pick"; error: string | null }
  | { kind: "preview"; loaded: Loaded }
  | { kind: "sending"; sent: number; total: number }
  | { kind: "done"; outcome: RestoreOutcome }
  | { kind: "undone" };

const SHOWN = [
  "books",
  "reads",
  "progress",
  "highlights",
  "tags",
  "shelves",
  "goals",
  "rules",
] as const;

const server = {
  setup: restoreSetupAction,
  books: restoreBooksAction,
  extras: restoreExtrasAction,
};

/** Bring back a "download my data" file: pick it, look it over, restore it. */
export function RestoreFlow() {
  const t = useTranslations("Restore");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>({ kind: "pick", error: null });
  /** What an attempt that stopped had done, for the next one to carry on from. */
  const before = useRef<RestoreOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > RESTORE_LIMITS.fileBytes) {
      setStage({ kind: "pick", error: t("errors.tooBig") });
      return;
    }
    startTransition(async () => {
      try {
        const read = readRestoreFile(await file.text());
        if (!read.ok) {
          setStage({ kind: "pick", error: t(`errors.${read.reason}`) });
          return;
        }
        const here = await getImportKeysAction();
        const books = booksToRestore(read.file.books, here);
        setStage({
          kind: "preview",
          loaded: { name: file.name, file: read.file, books },
        });
      } catch {
        setStage({ kind: "pick", error: t("errors.generic") });
      }
    });
  }

  function onRestore({ file, books }: Loaded) {
    const total = books.length;
    setStage({ kind: "sending", sent: 0, total });
    startTransition(async () => {
      const outcome = await runRestore(
        server,
        file,
        books,
        (sent) => setStage({ kind: "sending", sent, total }),
        before.current,
      );
      before.current = outcome.stopped ? outcome : null;
      void queryClient.invalidateQueries({ queryKey: PALETTE_BOOKS_KEY });
      setStage({ kind: "done", outcome });
    });
  }

  function onUndo(undoId: string) {
    startTransition(async () => {
      const outcome = await undoAction(undoId);
      void queryClient.invalidateQueries({ queryKey: PALETTE_BOOKS_KEY });
      if (outcome.status === "undone") {
        before.current = null;
        setStage({ kind: "undone" });
      }
    });
  }

  const card =
    "flex scroll-mt-24 flex-col gap-5 rounded-3xl border bg-card/60 p-6 backdrop-blur-sm";
  const again = (
    <Button
      variant="ghost"
      size="lg"
      className="h-11 rounded-xl px-5"
      disabled={pending}
      onClick={() => setStage({ kind: "pick", error: null })}
    >
      {t("preview.another")}
    </Button>
  );

  if (stage.kind === "pick") {
    return (
      <section id="restore" className={card} aria-labelledby="restore-title">
        <h2 id="restore-title" className="text-xl font-semibold">
          {t("title")}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t("intro")}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("pick.label")}
          onChange={onPick}
        />
        <div>
          <Button
            variant="outline"
            size="lg"
            className="h-11 gap-2 rounded-xl px-5"
            disabled={pending}
            onClick={() => inputRef.current?.click()}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <FileUp className="size-4" aria-hidden />
            )}
            {t("pick.button")}
          </Button>
        </div>
        {stage.error && (
          <p role="alert" className="text-sm text-destructive">
            {stage.error}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{t("pick.privacy")}</p>
      </section>
    );
  }

  if (stage.kind === "preview") {
    const { name, file, books } = stage.loaded;
    const saved = Date.parse(file.exportedAt);
    const here = file.books.length - books.length;
    return (
      <section id="restore" className={card} aria-labelledby="restore-title">
        <div className="flex flex-col gap-1">
          <h2 id="restore-title" className="text-xl font-semibold">
            {t("preview.title")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {Number.isNaN(saved)
              ? name
              : t("preview.savedOn", {
                  date: format.dateTime(new Date(saved), { dateStyle: "long" }),
                })}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {SHOWN.map((what) => (
            <li
              key={what}
              className="flex flex-col rounded-2xl border border-border/70 bg-background/40 p-4"
            >
              <span className="text-2xl font-semibold tabular-nums">
                {format.number(file.counts[what])}
              </span>
              <span className="text-sm text-muted-foreground">
                {t(`preview.${what}`, { count: file.counts[what] })}
              </span>
            </li>
          ))}
        </ul>
        {(here > 0 || file.skipped > 0) && (
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            {here > 0 && <p>{t("preview.here", { count: here })}</p>}
            {file.skipped > 0 && (
              <p>{t("preview.skipped", { count: file.skipped })}</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            size="lg"
            className="h-11 gap-2 rounded-xl px-5"
            disabled={pending}
            onClick={() => onRestore(stage.loaded)}
          >
            <ArchiveRestore className="size-4" aria-hidden />
            {t("preview.start", { count: books.length })}
          </Button>
          {again}
        </div>
      </section>
    );
  }

  if (stage.kind === "sending") {
    const percent = stage.total
      ? Math.round((stage.sent / stage.total) * 100)
      : 0;
    return (
      <section
        id="restore"
        className={card}
        aria-labelledby="restore-title"
        aria-busy
      >
        <h2 id="restore-title" className="text-xl font-semibold">
          {t("sending.title")}
        </h2>
        <div
          role="progressbar"
          aria-label={t("sending.title")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2.5 overflow-hidden rounded-full bg-muted"
        >
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-amber to-coral"
            animate={{ width: `${percent}%` }}
            transition={springs.gentle}
          />
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {t("sending.progress", { sent: stage.sent, total: stage.total })}
        </p>
      </section>
    );
  }

  if (stage.kind === "undone") {
    return (
      <section id="restore" className={card} aria-labelledby="restore-title">
        <h2 id="restore-title" className="text-xl font-semibold">
          {t("undone.title")}
        </h2>
        <p className="text-muted-foreground">{t("undone.body")}</p>
        <div>{again}</div>
      </section>
    );
  }

  const { added, undoId, editions, stopped } = stage.outcome;
  // Anything that came back can be undone, even when no book was missing.
  const something = added > 0 || undoId !== null;
  return (
    <section
      id="restore"
      className={cn(card, "relative overflow-hidden")}
      aria-labelledby="restore-title"
    >
      {something && !stopped && !reduceMotion && <Sparks />}
      <h2 id="restore-title" className="text-2xl font-semibold">
        <span className="text-sunrise">
          {t(
            stopped
              ? "done.stoppedTitle"
              : something
                ? "done.title"
                : "done.nothingTitle",
          )}
        </span>
      </h2>
      <p className="text-muted-foreground" role="status">
        {t("done.body", { added })}
      </p>
      {stopped && (
        <p role="alert" className="text-sm text-destructive">
          {t(`done.${stopped}`)}
        </p>
      )}
      {Object.keys(editions).length > 0 && (
        <RestorePhotos editions={editions} />
      )}
      <div className="flex flex-wrap gap-2">
        <Link
          href="/app"
          className={cn(
            buttonVariants({ size: "lg" }),
            "h-11 gap-2 rounded-xl px-5",
          )}
        >
          <Library className="size-4" aria-hidden />
          {t("done.library")}
        </Link>
        {undoId && (
          <Button
            variant="ghost"
            size="lg"
            className="h-11 gap-2 rounded-xl px-5 text-muted-foreground"
            disabled={pending}
            onClick={() => onUndo(undoId)}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RotateCcw className="size-4" aria-hidden />
            )}
            {t("done.undo")}
          </Button>
        )}
        {stopped && again}
      </div>
    </section>
  );
}
