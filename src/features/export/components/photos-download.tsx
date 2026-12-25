"use client";

import { Download, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { zipPhotos } from "../photo-zip";
import { getPhotoLinksAction } from "../server/photos";

type Status =
  | { kind: "idle" }
  | { kind: "working"; done: number; total: number }
  | { kind: "note"; text: string; problem: boolean };

function save(zip: Blob) {
  const url = URL.createObjectURL(zip);
  const link = document.createElement("a");
  link.href = url;
  link.download = `foldline-photos-${new Date().toISOString().slice(0, 10)}.zip`;
  link.click();
  // Give the browser time to start the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Download every photo the reader added, as one zip made in their browser. */
export function PhotosDownload() {
  const t = useTranslations("Settings.data.formats.photos");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const working = status.kind === "working";

  async function download() {
    const problem = (text: string) =>
      setStatus({ kind: "note", text, problem: true });
    setStatus({ kind: "working", done: 0, total: 0 });
    try {
      const links = await getPhotoLinksAction();
      if (links.status === "error") {
        return problem(
          t(links.reason === "rateLimited" ? "rateLimited" : "failed"),
        );
      }
      const total = links.photos.length;
      if (total === 0) {
        return setStatus({ kind: "note", text: t("none"), problem: false });
      }
      const { zip, added, missing } = await zipPhotos(links.photos, (done) =>
        setStatus({ kind: "working", done, total }),
      );
      if (added === 0) return problem(t("failed"));
      save(zip);
      if (missing > 0) return problem(t("missing", { count: missing }));
      setStatus({
        kind: "note",
        text: t("done", { count: added }),
        problem: false,
      });
    } catch {
      problem(t("failed"));
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background/40 p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{t("title")}</span>
        <span className="text-sm text-muted-foreground">{t("body")}</span>
        <span
          role="status"
          className={
            status.kind === "note" && status.problem
              ? "text-sm text-amber empty:hidden"
              : "text-sm text-teal empty:hidden"
          }
        >
          {status.kind === "note" && status.text}
          {working &&
            status.total > 0 &&
            t("progress", { done: status.done, total: status.total })}
        </span>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={working}
        onClick={() => void download()}
        className="h-10 gap-2 rounded-xl px-4"
      >
        {working ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Download className="size-4" aria-hidden />
        )}
        {t("download")}
      </Button>
    </li>
  );
}
