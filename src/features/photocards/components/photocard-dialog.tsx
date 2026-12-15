"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Download, Share2, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { useRatingScale } from "@/features/custom/components/rating-scale";
import { cn } from "@/lib/utils";

import {
  type BookCardData,
  canvasToPngBlob,
  PHOTOCARD_HEIGHT,
  PHOTOCARD_WIDTH,
  type QuoteCardData,
  renderBookCard,
  renderQuoteCard,
} from "../render";
import {
  cardFilename,
  PHOTOCARD_PALETTES,
  PHOTOCARD_STYLES,
  type PhotocardStyleId,
} from "../styles";

export type PhotocardPayload =
  | {
      kind: "book";
      book: Omit<
        BookCardData,
        "showRating" | "showFinishDate" | "ratingText"
      > & {
        finishedOn?: string | null;
      };
    }
  | {
      kind: "quote";
      quote: QuoteCardData;
    };

export function PhotocardDialog({
  open,
  onOpenChange,
  payload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payload: PhotocardPayload;
}) {
  const t = useTranslations("Photocards");
  const tCommon = useTranslations("Common");
  const format = useFormatter();
  const scale = useRatingScale();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [styleId, setStyleId] = useState<PhotocardStyleId>("sunrise");
  const [showRating, setShowRating] = useState(true);
  const [showFinishDate, setShowFinishDate] = useState(true);
  const [busy, setBusy] = useState(false);
  const canShare = useSyncExternalStore(
    () => () => {},
    () =>
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function",
    () => false,
  );

  const ratingText =
    payload.kind === "book" && payload.book.rating && scale !== "off"
      ? scale === "ten"
        ? t("ratingTen", { points: payload.book.rating })
        : t("ratingStars", { stars: payload.book.rating / 2 })
      : null;

  const finishedLabel =
    payload.kind === "book" && payload.book.finishedOn
      ? t("finishedOn", {
          date: format.dateTime(
            new Date(`${payload.book.finishedOn}T00:00:00`),
            { dateStyle: "medium" },
          ),
        })
      : null;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function draw() {
      // Wait one animation frame for the Dialog Portal to mount the canvas ref.
      await new Promise((r) => requestAnimationFrame(r));
      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;
      if (payload.kind === "book") {
        await renderBookCard(
          canvas,
          {
            ...payload.book,
            showRating,
            showFinishDate,
            ratingText,
            finishedLabel,
          },
          styleId,
        );
      } else {
        await renderQuoteCard(canvas, payload.quote, styleId);
      }
    }

    void draw();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    payload,
    styleId,
    showRating,
    showFinishDate,
    ratingText,
    finishedLabel,
  ]);

  const filename =
    payload.kind === "book"
      ? cardFilename("book", payload.book.title)
      : cardFilename("quote", payload.quote.bookTitle);

  async function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setBusy(true);
    try {
      const blob = await canvasToPngBlob(canvas);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    const canvas = canvasRef.current;
    if (!canvas || !navigator.share) return;
    setBusy(true);
    try {
      const blob = await canvasToPngBlob(canvas);
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title:
            payload.kind === "book"
              ? payload.book.title
              : payload.quote.bookTitle,
        });
      } else {
        await handleDownload();
      }
    } catch {
      // User cancelled share sheet or share unavailable; keep dialog open.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-3xl border bg-card p-6 text-card-foreground shadow-2xl outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="font-heading text-xl font-semibold">
                {payload.kind === "book" ? t("bookTitle") : t("quoteTitle")}
              </Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">
                {t("privacy")}
              </Dialog.Description>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => onOpenChange(false)}
              aria-label={tCommon("close")}
              className="rounded-lg"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>

          <div className="mx-auto w-full max-w-68 overflow-hidden rounded-2xl border border-border/70 bg-background/60 shadow-lg">
            <canvas
              ref={canvasRef}
              width={PHOTOCARD_WIDTH}
              height={PHOTOCARD_HEIGHT}
              className="block aspect-[4/5] w-full"
            />
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              {t("styleLabel")}
            </p>
            <div className="flex flex-wrap gap-2">
              {PHOTOCARD_STYLES.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={styleId === id}
                  onClick={() => setStyleId(id)}
                  className={cn(
                    "inline-flex press items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                    styleId === id
                      ? "border-amber/60 bg-amber/15 text-amber"
                      : "border-border bg-background/50 text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden
                    className="size-3 rounded-full"
                    style={{ background: PHOTOCARD_PALETTES[id].swatch }}
                  />
                  {t(`styles.${id}`)}
                </button>
              ))}
            </div>
          </div>

          {payload.kind === "book" && (ratingText || finishedLabel) && (
            <div className="flex flex-wrap gap-3">
              {ratingText && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={showRating}
                    onChange={(e) => setShowRating(e.target.checked)}
                    className="size-4 accent-amber"
                  />
                  <span>{t("showRating")}</span>
                </label>
              )}
              {finishedLabel && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={showFinishDate}
                    onChange={(e) => setShowFinishDate(e.target.checked)}
                    className="size-4 accent-amber"
                  />
                  <span>{t("showFinishDate")}</span>
                </label>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            {canShare && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={handleShare}
                className="h-10 gap-2 rounded-xl px-4"
              >
                <Share2 className="size-4" aria-hidden />
                {t("share")}
              </Button>
            )}
            <Button
              type="button"
              disabled={busy}
              onClick={handleDownload}
              className="h-10 gap-2 rounded-xl px-5"
            >
              <Download className="size-4" aria-hidden />
              {t("download")}
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
