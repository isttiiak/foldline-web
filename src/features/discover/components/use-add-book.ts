"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  type AddBookState,
  type EditionFormat,
  quickAddInput,
} from "@/features/books/schemas";
import { addBookAction } from "@/features/books/server/actions";
import { enrichEditionBackgroundAction } from "@/features/books/server/detail-actions";
import { randomDesign } from "@/features/covers/designs";
import type { BookCandidate } from "@/features/metadata/types";
import { localToday } from "@/lib/dates";

/** The reading states a found book can be added with in one tap. */
export const ADD_STATES = ["planned", "reading", "finished"] as const;
export type AddState = (typeof ADD_STATES)[number];

/** Put a catalogue book on the shelf without going through the form. */
export function useAddBook() {
  const tForm = useTranslations("AddBook.form");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function add(
    book: BookCandidate,
    format: EditionFormat,
    state: AddState,
  ): Promise<Extract<AddBookState, { status: "added" }> | null> {
    setError(null);
    const payload = new FormData();
    payload.set(
      "book",
      JSON.stringify({
        ...quickAddInput(book, format, randomDesign()),
        state,
        // The day a book was finished is the reader's to say, on its page.
        ...(state === "reading" && { date: localToday() }),
      }),
    );
    const result = await addBookAction({ status: "idle" }, payload).catch(
      (): AddBookState => ({ status: "error", reason: "generic" }),
    );
    if (result.status === "duplicate") {
      setError(tForm("duplicate", { title: result.title }));
    } else if (result.status === "error") {
      setError(tForm(`errors.${result.reason}`));
    }
    if (result.status !== "added") return null;
    if (result.enrichEditionId) {
      void enrichEditionBackgroundAction(result.enrichEditionId)
        .then((enriched) => {
          if (enriched.changed) router.refresh();
        })
        .catch(() => {});
    }
    return result;
  }

  return { add, error };
}
