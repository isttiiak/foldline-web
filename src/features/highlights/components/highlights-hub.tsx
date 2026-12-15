"use client";

import {
  Heart,
  Image as ImageIcon,
  Pencil,
  Quote,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";

import { fieldClass } from "@/components/form-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { PhotocardDialog } from "@/features/photocards/components/photocard-dialog";
import { cn } from "@/lib/utils";

import { HIGHLIGHT_KINDS, type HighlightKind } from "../schemas";
import { filterHighlights } from "../search";
import {
  deleteHighlightAction,
  type HighlightActionResult,
  toggleHighlightFavouriteAction,
  updateHighlightAction,
} from "../server/actions";
import type { HubHighlight } from "../server/queries";
import { HighlightForm } from "./highlight-form";

export function HighlightsHub({ highlights }: { highlights: HubHighlight[] }) {
  const t = useTranslations("Highlights");
  const tKinds = useTranslations("Highlights.kinds");
  const format = useFormatter();

  const [query, setQuery] = useState("");
  const [bookId, setBookId] = useState("all");
  const [tag, setTag] = useState("all");
  const [kind, setKind] = useState<HighlightKind | "all">("all");
  const [favouritesOnly, setFavouritesOnly] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [shareItem, setShareItem] = useState<HubHighlight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const books = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of highlights) {
      if (!map.has(item.workId)) map.set(item.workId, item.bookTitle);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [highlights]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const item of highlights) {
      for (const itemTag of item.tags) set.add(itemTag);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [highlights]);

  const filtered = useMemo(
    () =>
      filterHighlights(highlights, {
        query,
        bookId,
        tag: tag === "all" ? "" : tag,
        kind,
        favouritesOnly,
      }),
    [highlights, query, bookId, tag, kind, favouritesOnly],
  );

  const hasFilters =
    Boolean(query.trim()) ||
    bookId !== "all" ||
    tag !== "all" ||
    kind !== "all" ||
    favouritesOnly;

  function clearFilters() {
    setQuery("");
    setBookId("all");
    setTag("all");
    setKind("all");
    setFavouritesOnly(false);
  }

  function run(
    action: () => Promise<HighlightActionResult>,
    after?: () => void,
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.status === "error") setError(t(`errors.${result.reason}`));
      else after?.();
    });
  }

  if (highlights.length === 0) {
    return (
      <section className="flex flex-col items-start gap-5 rounded-3xl border bg-card/60 p-8">
        <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-amber/15 text-amber">
          <Quote className="size-6" aria-hidden />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-xl font-semibold">{t("hubEmptyTitle")}</h2>
          <p className="max-w-md text-muted-foreground">{t("hubEmptyBody")}</p>
        </div>
        <Link
          href="/app"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-11 rounded-xl px-5",
          )}
        >
          {t("hubEmptyCta")}
        </Link>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-3xl border bg-card/60 p-5 backdrop-blur-sm">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchLabel")}
            className={cn(fieldClass, "h-12 pr-10 pl-10")}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("clearSearch")}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="highlights-filter-book"
              className="text-xs font-medium text-muted-foreground"
            >
              {t("filters.book")}
            </label>
            <select
              id="highlights-filter-book"
              value={bookId}
              onChange={(e) => setBookId(e.target.value)}
              className={cn(fieldClass, "h-11")}
            >
              <option value="all">{t("filters.allBooks")}</option>
              {books.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="highlights-filter-kind"
              className="text-xs font-medium text-muted-foreground"
            >
              {t("filters.kind")}
            </label>
            <select
              id="highlights-filter-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as HighlightKind | "all")}
              className={cn(fieldClass, "h-11")}
            >
              <option value="all">{t("filters.allKinds")}</option>
              {HIGHLIGHT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {tKinds(k)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="highlights-filter-tag"
              className="text-xs font-medium text-muted-foreground"
            >
              {t("filters.tag")}
            </label>
            <select
              id="highlights-filter-tag"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              className={cn(fieldClass, "h-11")}
            >
              <option value="all">{t("filters.allTags")}</option>
              {tags.map((itemTag) => (
                <option key={itemTag} value={itemTag}>
                  {itemTag}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              aria-pressed={favouritesOnly}
              onClick={() => setFavouritesOnly((prev) => !prev)}
              className={cn(
                "inline-flex h-11 flex-1 press items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none",
                favouritesOnly
                  ? "border-rose/50 bg-rose/15 text-rose"
                  : "border-border bg-background/60 text-muted-foreground hover:text-foreground",
              )}
            >
              <Heart
                className={cn("size-4", favouritesOnly && "fill-current")}
                aria-hidden
              />
              {t("filters.favourites")}
            </button>
            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                onClick={clearFilters}
                className="h-11 rounded-xl px-3"
              >
                {t("filters.reset")}
              </Button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-amber/30 bg-amber/10 px-4 py-2.5 text-sm text-amber"
        >
          {error}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-3xl border border-dashed border-border p-8">
          <p className="font-medium">{t("noMatches")}</p>
          <Button
            type="button"
            variant="outline"
            onClick={clearFilters}
            className="h-10 rounded-xl px-4"
          >
            {t("filters.reset")}
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-4" aria-label={t("title")}>
          {filtered.map((item) =>
            editingId === item.id ? (
              <li key={item.id}>
                <HighlightForm
                  initial={item}
                  pending={pending}
                  submitLabel={t("form.save")}
                  onCancel={() => setEditingId(null)}
                  onSave={(values) =>
                    run(
                      () =>
                        updateHighlightAction({
                          highlightId: item.id,
                          highlight: values,
                        }),
                      () => setEditingId(null),
                    )
                  }
                />
              </li>
            ) : (
              <li
                key={item.id}
                className="flex flex-col gap-3 rounded-3xl border bg-card/60 p-5 backdrop-blur-sm sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Link
                      href={`/app/books/${item.workId}`}
                      className="font-heading text-lg font-semibold break-words hover:text-amber focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
                    >
                      {item.bookTitle}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {item.authors.length > 0 && (
                        <span>{item.authors.join(", ")}</span>
                      )}
                      <span className="rounded-full border border-border bg-background/50 px-2 py-0.5 text-foreground">
                        {tKinds(item.kind)}
                      </span>
                      {item.location && <span>{item.location}</span>}
                      <span>
                        {format.dateTime(new Date(item.createdAt), {
                          dateStyle: "medium",
                        })}
                      </span>
                    </div>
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
                      onClick={() => setEditingId(item.id)}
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
                    {item.tags.map((itemTag) => (
                      <button
                        key={itemTag}
                        type="button"
                        onClick={() => setTag(itemTag)}
                        className="rounded-full bg-amber/15 px-2.5 py-0.5 text-xs text-amber transition-colors hover:bg-amber/25 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                      >
                        {itemTag}
                      </button>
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
              bookTitle: shareItem.bookTitle,
              authors: shareItem.authors,
              location: shareItem.location,
            },
          }}
        />
      )}
    </div>
  );
}
