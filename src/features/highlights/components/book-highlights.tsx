"use client";

import {
  Heart,
  Image as ImageIcon,
  Pencil,
  Plus,
  Quote,
  Trash2,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { PhotocardDialog } from "@/features/photocards/components/photocard-dialog";
import { cn } from "@/lib/utils";

import type { HighlightValues } from "../schemas";
import {
  createHighlightAction,
  deleteHighlightAction,
  type HighlightActionResult,
  toggleHighlightFavouriteAction,
  updateHighlightAction,
} from "../server/actions";
import type { BookHighlight } from "../server/queries";
import { HighlightForm } from "./highlight-form";

type Mode = { kind: "add" } | { kind: "edit"; id: string } | null;

export function BookHighlights({
  workId,
  readId,
  bookTitle,
  authors,
  highlights,
}: {
  workId: string;
  readId: string | null;
  bookTitle: string;
  authors: string[];
  highlights: BookHighlight[];
}) {
  const t = useTranslations("Highlights");
  const tKinds = useTranslations("Highlights.kinds");
  const format = useFormatter();
  const [mode, setMode] = useState<Mode>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [shareItem, setShareItem] = useState<BookHighlight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(
    action: () => Promise<HighlightActionResult>,
    after?: () => void,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.status === "error") {
        setError(t(`errors.${result.reason}`));
      } else {
        after?.();
      }
    });
  }

  return (
    <section
      aria-labelledby="book-highlights"
      className="flex flex-col gap-5 rounded-3xl border bg-card/60 p-6 backdrop-blur-sm sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-10 items-center justify-center rounded-2xl bg-amber/15 text-amber">
            <Quote className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="book-highlights" className="text-xl font-semibold">
              {t("bookTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("count", { count: highlights.length })}
            </p>
          </div>
        </div>
        {mode?.kind !== "add" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 rounded-xl px-3"
            onClick={() => {
              setError(null);
              setMode({ kind: "add" });
            }}
          >
            <Plus className="size-4" aria-hidden />
            {t("add")}
          </Button>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-amber/30 bg-amber/10 px-4 py-2.5 text-sm text-amber"
        >
          {error}
        </p>
      )}

      {mode?.kind === "add" && (
        <HighlightForm
          pending={pending}
          submitLabel={t("form.add")}
          onCancel={() => setMode(null)}
          onSave={(values: HighlightValues) =>
            run(
              () =>
                createHighlightAction({
                  workId,
                  readId,
                  highlight: values,
                }),
              () => setMode(null),
            )
          }
        />
      )}

      {highlights.length === 0 && mode?.kind !== "add" && (
        <p className="text-sm text-muted-foreground">{t("bookEmpty")}</p>
      )}

      {highlights.length > 0 && (
        <ul className="flex flex-col gap-4" aria-label={t("bookTitle")}>
          {highlights.map((item) =>
            mode?.kind === "edit" && mode.id === item.id ? (
              <li key={item.id}>
                <HighlightForm
                  initial={item}
                  pending={pending}
                  submitLabel={t("form.save")}
                  onCancel={() => setMode(null)}
                  onSave={(values) =>
                    run(
                      () =>
                        updateHighlightAction({
                          highlightId: item.id,
                          highlight: values,
                        }),
                      () => setMode(null),
                    )
                  }
                />
              </li>
            ) : (
              <li
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/40 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="rounded-full border border-border bg-card px-2.5 py-0.5 font-medium text-foreground">
                      {tKinds(item.kind)}
                    </span>
                    {item.location && <span>{item.location}</span>}
                    <span>
                      {format.dateTime(new Date(item.createdAt), {
                        dateStyle: "medium",
                      })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={pending}
                      aria-label={
                        item.favourite ? t("unfavourite") : t("favourite")
                      }
                      aria-pressed={item.favourite}
                      onClick={() =>
                        run(() =>
                          toggleHighlightFavouriteAction({
                            highlightId: item.id,
                            favourite: !item.favourite,
                          }),
                        )
                      }
                      className={cn(
                        "rounded-lg",
                        item.favourite && "text-rose hover:text-rose",
                      )}
                    >
                      <Heart
                        className={cn(
                          "size-4",
                          item.favourite && "fill-current",
                        )}
                        aria-hidden
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={pending}
                      aria-label={t("shareQuote")}
                      onClick={() => setShareItem(item)}
                      className="rounded-lg"
                    >
                      <ImageIcon className="size-4" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={pending}
                      aria-label={t("edit")}
                      onClick={() => {
                        setError(null);
                        setMode({ kind: "edit", id: item.id });
                      }}
                      className="rounded-lg"
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={pending}
                          className="h-8 rounded-lg px-2.5 text-xs"
                          onClick={() =>
                            run(
                              () =>
                                deleteHighlightAction({ highlightId: item.id }),
                              () => setConfirmDeleteId(null),
                            )
                          }
                        >
                          {t("deleteConfirm")}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={pending}
                          className="h-8 rounded-lg px-2.5 text-xs"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          {t("keep")}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={pending}
                        aria-label={t("delete")}
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="rounded-lg text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    )}
                  </div>
                </div>

                {item.text && (
                  <blockquote className="border-l-2 border-amber/60 pl-4 font-heading text-base leading-relaxed whitespace-pre-wrap text-foreground">
                    {item.text}
                  </blockquote>
                )}

                {item.note && (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
                    {item.note}
                  </p>
                )}

                {item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-amber/15 px-2.5 py-0.5 text-xs text-amber"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {shareItem && (
        <PhotocardDialog
          open
          onOpenChange={(next) => {
            if (!next) setShareItem(null);
          }}
          payload={{
            kind: "quote",
            quote: {
              quote: shareItem.text ?? shareItem.note ?? "",
              bookTitle,
              authors,
              location: shareItem.location,
            },
          }}
        />
      )}
    </section>
  );
}
