"use client";

import { Dialog } from "@base-ui/react/dialog";
import { CameraOff, Loader2, ScanBarcode, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import { createIsbnDetector, extractIsbnFromBarcodes } from "../barcode";

type ScanStatus =
  "starting" | "scanning" | "denied" | "noCamera" | "unavailable";

function stopStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export function BarcodeScannerButton({
  onDetected,
  onFallbackToType,
}: {
  onDetected: (isbn13: string) => void;
  onFallbackToType?: () => void;
}) {
  const t = useTranslations("AddBook.scan");
  const tCommon = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ScanStatus>("starting");
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let busy = false;

    async function start() {
      setStatus("starting");
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        if (!cancelled) setStatus("unavailable");
        return;
      }

      try {
        const [media, detector] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false,
          }),
          createIsbnDetector(),
        ]);

        if (cancelled) {
          stopStream(media);
          return;
        }
        stream = media;

        const video = videoRef.current;
        if (video) {
          video.srcObject = media;
          await video.play().catch(() => {});
        }
        if (!cancelled) setStatus("scanning");

        timer = setInterval(async () => {
          if (cancelled || busy) return;
          const el = videoRef.current;
          if (!el || el.readyState < 2 || el.videoWidth === 0) return;
          busy = true;
          try {
            const codes = await detector.detect(el);
            const isbn = extractIsbnFromBarcodes(codes.map((c) => c.rawValue));
            if (isbn && !cancelled) {
              cancelled = true;
              if (timer) clearInterval(timer);
              stopStream(stream);
              stream = null;
              setOpen(false);
              onDetected(isbn);
            }
          } catch {
            // Ignore transient frame decode failures.
          } finally {
            busy = false;
          }
        }, 250);
      } catch (error) {
        if (cancelled) return;
        const name = error instanceof Error ? error.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setStatus("denied");
        } else if (
          name === "NotFoundError" ||
          name === "DevicesNotFoundError" ||
          name === "NotReadableError"
        ) {
          setStatus("noCamera");
        } else {
          setStatus("unavailable");
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stopStream(stream);
    };
  }, [open, onDetected]);

  function closeToType() {
    setOpen(false);
    onFallbackToType?.();
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setOpen(true)}
        aria-label={t("open")}
        title={t("open")}
        className="size-10 rounded-xl text-muted-foreground hover:text-amber"
      >
        <ScanBarcode className="size-5" aria-hidden />
      </Button>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-3xl border bg-card p-6 text-card-foreground shadow-2xl outline-none">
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
                onClick={() => setOpen(false)}
                aria-label={tCommon("close")}
                className="rounded-lg"
              >
                <X className="size-4" aria-hidden />
              </Button>
            </div>

            {status === "starting" || status === "scanning" ? (
              <div className="relative overflow-hidden rounded-2xl border bg-background/80">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="aspect-[4/3] w-full object-cover"
                />
                {status === "starting" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 text-sm text-muted-foreground">
                    <Loader2
                      className="size-6 animate-spin text-amber"
                      aria-hidden
                    />
                    <span>{t("starting")}</span>
                  </div>
                )}
                {status === "scanning" && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-dashed border-amber/70"
                  />
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-border/70 bg-background/50 p-6 text-center">
                <CameraOff className="size-8 text-amber" aria-hidden />
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t(`errors.${status}`)}
                </p>
              </div>
            )}

            <p className="text-xs text-muted-foreground">{t("privacy")}</p>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeToType}
                className="h-10 rounded-xl px-4"
              >
                {t("typeInstead")}
              </Button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
