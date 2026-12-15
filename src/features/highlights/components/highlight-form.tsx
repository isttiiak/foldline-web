"use client";

import { Heart, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { ChoiceChips } from "@/components/choice-chips";
import { Field, fieldClass } from "@/components/form-field";
import { TagInput } from "@/components/tag-input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import {
  HIGHLIGHT_KINDS,
  HIGHLIGHT_LIMITS,
  type HighlightKind,
  type HighlightValues,
} from "../schemas";

export function HighlightForm({
  initial,
  pending,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial?: Partial<HighlightValues>;
  pending: boolean;
  submitLabel: string;
  onSave: (values: HighlightValues) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("Highlights.form");
  const tKinds = useTranslations("Highlights.kinds");
  const id = useId();

  const [kind, setKind] = useState<HighlightKind>(initial?.kind ?? "highlight");
  const [text, setText] = useState(initial?.text ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [favourite, setFavourite] = useState(initial?.favourite ?? false);
  const [contentError, setContentError] = useState<string | null>(null);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() && !note.trim()) {
      setContentError(t("contentRequired"));
      return;
    }
    setContentError(null);
    onSave({
      kind,
      text: text.trim() || null,
      note: note.trim() || null,
      location: location.trim() || null,
      tags,
      favourite,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-background/40 p-4 sm:p-5"
    >
      <ChoiceChips
        legend={t("kind")}
        name={`${id}-kind`}
        options={HIGHLIGHT_KINDS}
        value={kind}
        onChange={setKind}
        label={(k) => tKinds(k)}
        size="sm"
        disabled={pending}
      />

      <Field
        id={`${id}-text`}
        label={t("quote")}
        error={contentError ?? undefined}
      >
        <textarea
          id={`${id}-text`}
          rows={3}
          maxLength={HIGHLIGHT_LIMITS.text}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (contentError) setContentError(null);
          }}
          placeholder={t("quotePlaceholder")}
          aria-invalid={contentError ? true : undefined}
          className={cn(fieldClass, "min-h-24 py-3")}
        />
      </Field>

      <Field id={`${id}-note`} label={t("note")}>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={HIGHLIGHT_LIMITS.note}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            if (contentError) setContentError(null);
          }}
          placeholder={t("notePlaceholder")}
          className={cn(fieldClass, "min-h-20 py-3")}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-location`} label={t("location")}>
          <input
            id={`${id}-location`}
            type="text"
            maxLength={HIGHLIGHT_LIMITS.location}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={t("locationPlaceholder")}
            className={cn(fieldClass, "h-11")}
          />
        </Field>

        <div className="flex items-end">
          <button
            type="button"
            aria-pressed={favourite}
            onClick={() => setFavourite((prev) => !prev)}
            className={cn(
              "inline-flex h-11 press items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none",
              favourite
                ? "border-rose/50 bg-rose/15 text-rose"
                : "border-border bg-background/50 text-muted-foreground hover:text-foreground",
            )}
          >
            <Heart
              className={cn("size-4", favourite && "fill-current")}
              aria-hidden
            />
            {t("favourite")}
          </button>
        </div>
      </div>

      <Field id={`${id}-tags`} label={t("tags")}>
        <TagInput
          id={`${id}-tags`}
          values={tags}
          onChange={setTags}
          max={HIGHLIGHT_LIMITS.tags}
          maxLength={HIGHLIGHT_LIMITS.tag}
          placeholder={t("tagsPlaceholder")}
          fullPlaceholder={t("tagsFull")}
          removeLabel={(tag) => t("removeTag", { tag })}
        />
      </Field>

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={pending}
          className="h-10 rounded-xl px-4"
        >
          {t("cancel")}
        </Button>
        <Button
          type="submit"
          disabled={pending}
          className="h-10 gap-2 rounded-xl px-5"
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
