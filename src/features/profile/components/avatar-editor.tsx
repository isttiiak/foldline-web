"use client";

import { Camera, Check, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { springs } from "@/lib/motion";

import { resizePhoto } from "@/lib/images";
import { AVATAR_TYPES, type AvatarState } from "../schemas";
import { removeAvatarAction, uploadAvatarAction } from "../server/actions";
import { UserAvatar } from "./user-avatar";

const idle: AvatarState = { status: "idle" };

/**
 * The profile photo with a camera button on it: pick, shrink in the browser, upload.
 * With `children` beside it; removing an own photo is offered while editing.
 */
export function AvatarEditor({
  avatarSrc,
  name,
  hasOwnPhoto,
  hasProviderPhoto,
  editing,
  children,
}: {
  avatarSrc: string | null;
  name: string | null;
  hasOwnPhoto: boolean;
  hasProviderPhoto: boolean;
  editing: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("Profile.photo");
  const inputRef = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [localError, setLocalError] = useState<"type" | "generic" | null>(null);
  const [uploadState, upload, uploading] = useActionState(
    uploadAvatarAction,
    idle,
  );
  const [removeState, remove, removing] = useActionState(
    removeAvatarAction,
    idle,
  );
  const label = t(hasOwnPhoto || hasProviderPhoto ? "change" : "add");

  const busy = preparing || uploading || removing;
  const latest =
    (uploadState.status === "saved" ? uploadState.savedAt : 0) >
    (removeState.status === "saved" ? removeState.savedAt : 0)
      ? uploadState
      : removeState;
  const serverError =
    uploadState.status === "error"
      ? uploadState.reason
      : removeState.status === "error"
        ? removeState.reason
        : null;
  const error = localError ?? serverError;

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setLocalError(null);
    if (!file.type.startsWith("image/")) {
      setLocalError("type");
      return;
    }
    setPreparing(true);
    try {
      const photo = await resizePhoto(file);
      const formData = new FormData();
      formData.set("avatar", photo);
      startTransition(() => upload(formData));
    } catch {
      setLocalError("generic");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-6">
        <div className="relative w-fit rounded-full bg-[linear-gradient(135deg,var(--amber),var(--rose),var(--teal))] p-1 shadow-[0_18px_40px_-16px_rgb(240_122_90/0.7)]">
          <UserAvatar
            src={avatarSrc}
            name={name}
            size={120}
            className="ring-4 ring-card"
          />
          <AnimatePresence>
            {busy && (
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-1 flex items-center justify-center rounded-full bg-background/60"
              >
                <Loader2
                  className="size-6 animate-spin text-amber"
                  aria-hidden
                />
              </motion.span>
            )}
          </AnimatePresence>
          <input
            ref={inputRef}
            type="file"
            accept={[...AVATAR_TYPES, "image/heic", "image/heif"].join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={onPick}
          />
          <Button
            type="button"
            variant="secondary"
            className="absolute right-0 bottom-0 size-10 rounded-full border-border p-0 shadow-lg ring-4 ring-card"
            disabled={busy}
            aria-label={label}
            title={label}
            onClick={() => inputRef.current?.click()}
          >
            <Camera className="size-4.5" aria-hidden />
          </Button>
        </div>
        {children}
      </div>
      {editing && (
        <p className="text-sm text-muted-foreground">
          {t("hint")}
          {hasOwnPhoto && (
            <>
              {" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => startTransition(() => remove())}
                className="rounded font-medium text-amber underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none disabled:opacity-50"
              >
                {t(hasProviderPhoto ? "useProvider" : "remove")}
              </button>
            </>
          )}
        </p>
      )}
      <div aria-live="polite" className="text-sm empty:hidden">
        {error ? (
          <p role="alert" className="text-destructive">
            {t(`errors.${error}`)}
          </p>
        ) : (
          latest.status === "saved" &&
          !busy && (
            <motion.p
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={springs.gentle}
              className="flex items-center gap-1.5 text-teal"
            >
              <Check className="size-4" aria-hidden />
              {t("saved")}
            </motion.p>
          )
        )}
      </div>
    </div>
  );
}
