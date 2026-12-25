"use client";

import { Loader2, Pause, Play, Plus, Trash2, Wand2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";

import { Field, fieldClass } from "@/components/form-field";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  EDITION_FORMATS,
  type EditionFormat,
  READ_STATES,
  type ReadState,
} from "@/features/books/schemas";
import type { Shelf, Tag } from "@/features/shelves/server/queries";
import { useOfferUndo } from "@/features/undo/components/undo-toast";
import { cn } from "@/lib/utils";

import {
  type AutomationRule,
  RULE_ACTION_TYPES,
  RULE_TRIGGERS,
  type RuleAction,
  type RuleActionType,
  type RuleTrigger,
} from "../schemas";
import {
  createRuleAction,
  deleteRuleAction,
  previewRulesAction,
  type RuleActionResult,
  runRulesNowAction,
  toggleRuleAction,
} from "../server/actions";

type RuleActionError = Extract<RuleActionResult, { status: "error" }>;

export function RulesManager({
  rules,
  shelves,
  tags,
}: {
  rules: AutomationRule[];
  shelves: Shelf[];
  tags: Tag[];
}) {
  const t = useTranslations("Rules");
  const tStates = useTranslations("AddBook.states");
  const tFormats = useTranslations("AddBook.formats");
  const id = useId();

  const manualShelves = shelves.filter(
    (s): s is Extract<Shelf, { kind: "manual" }> => s.kind === "manual",
  );
  const shelfNames = new Map(manualShelves.map((s) => [s.id, s.name]));
  const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<RuleTrigger>("read_state_changed");
  const [condState, setCondState] = useState<ReadState | "">("finished");
  const [condTagId, setCondTagId] = useState<string>("");
  const [condFormat, setCondFormat] = useState<EditionFormat | "">("");
  const [actionType, setActionType] = useState<RuleActionType>(
    manualShelves.length > 0 ? "add_to_shelf" : "add_tag",
  );
  const [targetShelfId, setTargetShelfId] = useState(
    manualShelves[0]?.id ?? "",
  );
  const [targetTagId, setTargetTagId] = useState(tags[0]?.id ?? "");

  const effectiveActionType: RuleActionType =
    actionType === "add_tag" && tags.length === 0 && manualShelves.length > 0
      ? "add_to_shelf"
      : actionType !== "add_tag" &&
          manualShelves.length === 0 &&
          tags.length > 0
        ? "add_tag"
        : actionType;
  const effectiveShelfId = manualShelves.some((s) => s.id === targetShelfId)
    ? targetShelfId
    : (manualShelves[0]?.id ?? "");
  const effectiveTagId = tags.some((tag) => tag.id === targetTagId)
    ? targetTagId
    : (tags[0]?.id ?? "");

  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** How many books a run would change, while asking whether to go ahead. */
  const [confirm, setConfirm] = useState({ open: false, books: 0 });
  const offerUndo = useOfferUndo();

  const canCreate = manualShelves.length > 0 || tags.length > 0;

  function run<T extends { status: "saved" }>(
    action: () => Promise<T | RuleActionError>,
    after?: (result: T) => void,
  ) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await action();
      if (result.status === "error") {
        setError(t(`errors.${result.reason}`));
      } else {
        after?.(result);
      }
    });
  }

  /** Say what would change before anything does. */
  function askToRun() {
    run(previewRulesAction, ({ books }) => {
      if (books === 0) setNotice(t("applied", { count: 0 }));
      else setConfirm({ open: true, books });
    });
  }

  function runNow() {
    setConfirm((current) => ({ ...current, open: false }));
    run(runRulesNowAction, ({ books, undo }) => {
      setNotice(t("applied", { count: books }));
      offerUndo(undo);
    });
  }

  function buildAction(): RuleAction | null {
    if (effectiveActionType === "add_tag") {
      return effectiveTagId ? { type: "add_tag", tagId: effectiveTagId } : null;
    }
    if (!effectiveShelfId) return null;
    return { type: effectiveActionType, shelfId: effectiveShelfId };
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const action = buildAction();
    if (!name.trim() || !action) {
      setError(t("errors.invalid"));
      return;
    }
    run(
      () =>
        createRuleAction({
          name: name.trim(),
          trigger,
          conditions: {
            state: condState || null,
            tagId: condTagId || null,
            format: condFormat || null,
          },
          action,
        }),
      () => {
        setName("");
        setAdding(false);
      },
    );
  }

  function describeRule(rule: AutomationRule): string {
    const parts: string[] = [t(`triggers.${rule.trigger}`)];
    if (rule.conditions.state) {
      parts.push(
        t("condSummary.state", { state: tStates(rule.conditions.state) }),
      );
    }
    if (rule.conditions.tagId) {
      parts.push(
        t("condSummary.tag", {
          tag: tagNames.get(rule.conditions.tagId) ?? t("deletedItem"),
        }),
      );
    }
    if (rule.conditions.format) {
      parts.push(
        t("condSummary.format", { format: tFormats(rule.conditions.format) }),
      );
    }

    let thenLabel = "";
    if (rule.action.type === "add_to_shelf") {
      thenLabel = t("actionSummary.add_to_shelf", {
        shelf: shelfNames.get(rule.action.shelfId) ?? t("deletedItem"),
      });
    } else if (rule.action.type === "remove_from_shelf") {
      thenLabel = t("actionSummary.remove_from_shelf", {
        shelf: shelfNames.get(rule.action.shelfId) ?? t("deletedItem"),
      });
    } else {
      thenLabel = t("actionSummary.add_tag", {
        tag: tagNames.get(rule.action.tagId) ?? t("deletedItem"),
      });
    }

    return `${parts.join(" · ")} -> ${thenLabel}`;
  }

  return (
    <section
      aria-labelledby="automation-rules-heading"
      className="flex flex-col gap-5 rounded-3xl border bg-card/60 p-6 backdrop-blur-sm sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-teal/15 text-teal">
            <Wand2 className="size-5" aria-hidden />
          </span>
          <div className="flex flex-col gap-1">
            <h2 id="automation-rules-heading" className="text-xl font-semibold">
              {t("title")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("intro")}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {rules.some((r) => r.enabled) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={askToRun}
              className="h-9 gap-1.5 rounded-xl px-3"
            >
              <Play className="size-3.5" aria-hidden />
              {t("runNow")}
            </Button>
          )}
          {canCreate && !adding && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setError(null);
                setNotice(null);
                setAdding(true);
              }}
              className="h-9 gap-1.5 rounded-xl px-3"
            >
              <Plus className="size-4" aria-hidden />
              {t("add")}
            </Button>
          )}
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
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-teal/30 bg-teal/10 px-4 py-2.5 text-sm text-teal"
        >
          {notice}
        </p>
      )}

      {!canCreate && (
        <p className="text-sm text-muted-foreground">
          {t("needShelvesOrTags")}
        </p>
      )}

      {adding && (
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 rounded-2xl border border-border/80 bg-background/40 p-4 sm:p-5"
        >
          <Field id={`${id}-name`} label={t("form.name")}>
            <input
              id={`${id}-name`}
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("form.namePlaceholder")}
              className={cn(fieldClass, "h-11")}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={`${id}-trigger`} label={t("form.trigger")}>
              <select
                id={`${id}-trigger`}
                value={trigger}
                onChange={(e) => setTrigger(e.target.value as RuleTrigger)}
                className={cn(fieldClass, "h-11")}
              >
                {RULE_TRIGGERS.map((tr) => (
                  <option key={tr} value={tr}>
                    {t(`triggers.${tr}`)}
                  </option>
                ))}
              </select>
            </Field>

            <Field id={`${id}-state`} label={t("form.conditionState")}>
              <select
                id={`${id}-state`}
                value={condState}
                onChange={(e) => setCondState(e.target.value as ReadState | "")}
                className={cn(fieldClass, "h-11")}
              >
                <option value="">{t("form.any")}</option>
                {READ_STATES.map((s) => (
                  <option key={s} value={s}>
                    {tStates(s)}
                  </option>
                ))}
              </select>
            </Field>

            <Field id={`${id}-cond-tag`} label={t("form.conditionTag")}>
              <select
                id={`${id}-cond-tag`}
                value={condTagId}
                onChange={(e) => setCondTagId(e.target.value)}
                className={cn(fieldClass, "h-11")}
              >
                <option value="">{t("form.any")}</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field id={`${id}-cond-format`} label={t("form.conditionFormat")}>
              <select
                id={`${id}-cond-format`}
                value={condFormat}
                onChange={(e) =>
                  setCondFormat(e.target.value as EditionFormat | "")
                }
                className={cn(fieldClass, "h-11")}
              >
                <option value="">{t("form.any")}</option>
                {EDITION_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {tFormats(f)}
                  </option>
                ))}
              </select>
            </Field>

            <Field id={`${id}-action`} label={t("form.action")}>
              <select
                id={`${id}-action`}
                value={effectiveActionType}
                onChange={(e) =>
                  setActionType(e.target.value as RuleActionType)
                }
                className={cn(fieldClass, "h-11")}
              >
                {RULE_ACTION_TYPES.map((type) => {
                  const disabledOption =
                    type === "add_tag"
                      ? tags.length === 0
                      : manualShelves.length === 0;
                  return (
                    <option key={type} value={type} disabled={disabledOption}>
                      {t(`actions.${type}`)}
                    </option>
                  );
                })}
              </select>
            </Field>

            {effectiveActionType === "add_tag" ? (
              <Field id={`${id}-target-tag`} label={t("form.targetTag")}>
                <select
                  id={`${id}-target-tag`}
                  value={effectiveTagId}
                  onChange={(e) => setTargetTagId(e.target.value)}
                  className={cn(fieldClass, "h-11")}
                >
                  {tags.map((tag) => (
                    <option key={tag.id} value={tag.id}>
                      {tag.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field id={`${id}-target-shelf`} label={t("form.targetShelf")}>
                <select
                  id={`${id}-target-shelf`}
                  value={effectiveShelfId}
                  onChange={(e) => setTargetShelfId(e.target.value)}
                  className={cn(fieldClass, "h-11")}
                >
                  {manualShelves.map((shelf) => (
                    <option key={shelf.id} value={shelf.id}>
                      {shelf.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setAdding(false)}
              className="h-10 rounded-xl px-4"
            >
              {t("form.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={pending}
              className="h-10 gap-2 rounded-xl px-5"
            >
              {pending && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              {t("form.save")}
            </Button>
          </div>
        </form>
      )}

      {rules.length === 0 && !adding ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t("title")}>
          {rules.map((rule) => (
            <li
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-background/40 p-4"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{rule.name}</span>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-xs",
                      rule.enabled
                        ? "border-teal/40 bg-teal/15 text-teal"
                        : "border-border text-muted-foreground",
                    )}
                  >
                    {rule.enabled ? t("enabled") : t("paused")}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {describeRule(rule)}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={pending}
                  aria-label={rule.enabled ? t("pause") : t("resume")}
                  onClick={() =>
                    run(() =>
                      toggleRuleAction({
                        ruleId: rule.id,
                        enabled: !rule.enabled,
                      }),
                    )
                  }
                  className="rounded-lg"
                >
                  {rule.enabled ? (
                    <Pause className="size-4" aria-hidden />
                  ) : (
                    <Play className="size-4" aria-hidden />
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={pending}
                  aria-label={t("delete")}
                  onClick={() =>
                    run(() => deleteRuleAction({ ruleId: rule.id }))
                  }
                  className="rounded-lg text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={confirm.open}
        onOpenChange={(open) => setConfirm((current) => ({ ...current, open }))}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t("confirm.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("confirm.body", { count: confirm.books })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogClose
              render={
                <Button variant="ghost" className="h-10 rounded-xl px-4" />
              }
            >
              {t("form.cancel")}
            </AlertDialogClose>
            <Button className="h-10 rounded-xl px-4" onClick={runNow}>
              {t("confirm.run")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
