"use client";

import { ImageUp, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import type { IdMap } from "../bundles";
import { photosIn, type RestoredPhoto, sendPhotos } from "../photos";
import { RESTORE_LIMITS } from "../schemas";
import { restoreAvatarAction, restoreCoverAction } from "../server/actions";

type Status =
  | { kind: "idle" }
  | { kind: "working"; done: number; total: number }
  | { kind: "note"; text: string; problem: boolean };

async function send({ editionId, file }: RestoredPhoto) {
  const form = new FormData();
  form.set(editionId ? "cover" : "avatar", file);
  if (editionId) form.set("editionId", editionId);
  const saved = await (editionId
    ? restoreCoverAction(form)
    : restoreAvatarAction(form));
  return saved.status === "error" ? "failed" : saved.status;
}

/** The second step of a restore: photos from their own zip, back on their books. */
export function RestorePhotos({ editions }: { editions: IdMap }) {
  const t = useTranslations("Restore.photos");
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const working = status.kind === "working";

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const note = (text: string, problem: boolean) =>
      setStatus({ kind: "note", text, problem });
    if (file.size > RESTORE_LIMITS.zipBytes) return note(t("tooBig"), true);
    setStatus({ kind: "working", done: 0, total: 0 });
    const photos = await photosIn(
      new Uint8Array(await file.arrayBuffer()),
      editions,
    );
    if (!photos) return note(t("unreadable"), true);
    const { added, missing } = await sendPhotos(photos, send, (done) =>
      setStatus({ kind: "working", done, total: photos.length }),
    );
    router.refresh();
    if (missing > 0) note(t("missing", { count: missing }), true);
    else note(t("done", { count: added }), false);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-background/40 p-4">
      <h3 className="font-medium">{t("title")}</h3>
      <p className="text-sm text-muted-foreground">{t("body")}</p>
      <input
        ref={inputRef}
        type="file"
        accept=".zip,application/zip"
        className="sr-only"
        tabIndex={-1}
        aria-label={t("label")}
        onChange={onPick}
      />
      <div>
        <Button
          variant="outline"
          className="h-10 gap-2 rounded-xl px-4"
          disabled={working}
          onClick={() => inputRef.current?.click()}
        >
          {working ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <ImageUp className="size-4" aria-hidden />
          )}
          {t("button")}
        </Button>
      </div>
      <p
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
      </p>
    </div>
  );
}
