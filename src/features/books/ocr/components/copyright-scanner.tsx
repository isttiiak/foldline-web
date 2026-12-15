"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Camera, Loader2, ScanText, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { ChoiceChips } from "@/components/choice-chips";
import { Button } from "@/components/ui/button";

import { type CopyrightPrefill, parseCopyrightPage } from "../parse-copyright";
import { type OcrLanguage, runCopyrightOcr } from "../run-ocr";

const OCR_LANGUAGES: readonly OcrLanguage[] = ["eng+ben", "eng", "ben"];

export function CopyrightScannerButton({
  onScanned,
}: {
  onScanned: (prefill: CopyrightPrefill) => void;
}) {
  const t = useTranslations("AddBook.ocr");
  const tCommon = useTranslations("Common");
  const id = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<OcrLanguage>("eng+ben");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function onPickFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setBusy(true);
    setProgress(0);
    try {
      const text = await runCopyrightOcr(file, language, setProgress);
      const prefill = parseCopyrightPage(text);
      const hasAny =
        Boolean(prefill.title) ||
        Boolean(prefill.authors?.length) ||
        Boolean(prefill.publisher) ||
        Boolean(prefill.publishedDate) ||
        Boolean(prefill.isbn) ||
        Boolean(prefill.editionStatement);
      if (!hasAny) {
        setError(t("noText"));
        return;
      }
      setOpen(false);
      onScanned(prefill);
    } catch {
      setError(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="h-10 gap-2 rounded-xl px-4"
      >
        <ScanText className="size-4 text-teal" aria-hidden />
        {t("open")}
      </Button>

      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-5 rounded-3xl border bg-card p-6 text-card-foreground shadow-2xl outline-none">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <Dialog.Title className="font-heading text-xl font-semibold">
                  {t("title")}
                </Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">
                  {t("body")}
                </Dialog.Description>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={busy}
                onClick={() => setOpen(false)}
                aria-label={tCommon("close")}
                className="rounded-lg"
              >
                <X className="size-4" aria-hidden />
              </Button>
            </div>

            <ChoiceChips
              legend={t("languageLabel")}
              name={`${id}-ocr-lang`}
              options={OCR_LANGUAGES}
              value={language}
              onChange={setLanguage}
              label={(lang) => t(`languages.${lang}`)}
              tone="teal"
              size="sm"
              disabled={busy}
            />

            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={onPickFile}
              className="sr-only"
              tabIndex={-1}
            />

            {busy ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/50 p-5">
                <div className="flex items-center gap-3 text-sm font-medium">
                  <Loader2
                    className="size-4 animate-spin text-teal"
                    aria-hidden
                  />
                  <span>{t("reading", { progress })}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-background">
                  <div
                    className="h-full rounded-full bg-teal transition-all duration-200"
                    style={{ width: `${Math.max(8, progress)}%` }}
                  />
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => fileRef.current?.click()}
                className="h-12 gap-2 rounded-2xl border-dashed px-5"
              >
                <Camera className="size-5 text-teal" aria-hidden />
                {t("pickPhoto")}
              </Button>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-amber/30 bg-amber/10 px-4 py-2.5 text-sm text-amber"
              >
                {error}
              </p>
            )}

            <p className="text-xs text-muted-foreground">{t("privacy")}</p>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
