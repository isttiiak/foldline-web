import { foldText, phoneticKey, tokenize } from "@/features/search/phonetic";

import type { HighlightKind } from "./schemas";

export type SearchableHighlight = {
  workId: string;
  kind: HighlightKind;
  text: string | null;
  note: string | null;
  location: string | null;
  tags: string[];
  favourite: boolean;
  bookTitle?: string;
  bookTitleRomanized?: string | null;
  authors?: string[];
};

export type HighlightFilters = {
  query?: string;
  bookId?: string;
  tag?: string;
  kind?: HighlightKind | "all";
  favouritesOnly?: boolean;
};

function matchesToken(
  token: string,
  key: string,
  folded: string,
  keys: string[],
): boolean {
  if (folded.includes(token)) return true;
  if (key.length < 2) return false;
  return keys.some(
    (candidate) =>
      candidate === key || (key.length >= 3 && candidate.startsWith(key)),
  );
}

/**
 * Filter highlights by book, tag, kind, favourite status, and Bengali-aware
 * phonetic search across quote, note, location, tags, book title, and authors.
 */
export function filterHighlights<T extends SearchableHighlight>(
  items: readonly T[],
  filters: HighlightFilters,
): T[] {
  const queryTokens = filters.query?.trim() ? tokenize(filters.query) : [];
  const wantedTag = filters.tag?.trim().toLowerCase() || "";

  return items.filter((item) => {
    if (
      filters.bookId &&
      filters.bookId !== "all" &&
      item.workId !== filters.bookId
    ) {
      return false;
    }
    if (filters.kind && filters.kind !== "all" && item.kind !== filters.kind) {
      return false;
    }
    if (filters.favouritesOnly && !item.favourite) {
      return false;
    }
    if (
      wantedTag &&
      !item.tags.some((tag) => tag.toLowerCase() === wantedTag)
    ) {
      return false;
    }
    if (queryTokens.length === 0) return true;

    const haystack = [
      item.text ?? "",
      item.note ?? "",
      item.location ?? "",
      ...item.tags,
      item.bookTitle ?? "",
      item.bookTitleRomanized ?? "",
      ...(item.authors ?? []),
    ]
      .filter(Boolean)
      .join(" ");

    const folded = foldText(haystack);
    const keys = tokenize(haystack).map(phoneticKey);

    return queryTokens.every((token) =>
      matchesToken(token, phoneticKey(token), folded, keys),
    );
  });
}
