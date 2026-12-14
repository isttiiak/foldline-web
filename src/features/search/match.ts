import { toAsciiDigits } from "@/lib/text";

import { foldText, phoneticKey, tokenize } from "./phonetic";

export type SearchableBook = {
  title: string;
  titleRomanized?: string | null;
  originalTitle?: string | null;
  subtitle?: string | null;
  seriesName?: string | null;
  authors: string[];
  isbns?: string[];
  tags?: string[];
};

function cleanIsbnDigits(value: string): string {
  return toAsciiDigits(value)
    .replace(/[^0-9xX]/g, "")
    .toLowerCase();
}

function tokenMatchesField(
  queryToken: string,
  queryKey: string,
  fieldFolded: string,
  fieldKeys: string[],
): boolean {
  if (fieldFolded.includes(queryToken)) return true;
  if (queryKey.length < 2) return false;
  return fieldKeys.some(
    (key) =>
      key === queryKey || (queryKey.length >= 3 && key.startsWith(queryKey)),
  );
}

/**
 * Score how well a book matches a user query (lower is better), or null when it
 * does not match. Supports Bangla + Latin phonetic matching across title,
 * romanized title, original title, subtitle, series, authors, ISBNs, and tags.
 */
export function searchRank(book: SearchableBook, query: string): number | null {
  const trimmed = query.trim();
  if (!trimmed) return 0;

  // Direct ISBN search (10 or 13 digits, allowing hyphens/spaces/Bangla digits).
  const isbnQuery = cleanIsbnDigits(trimmed);
  if (isbnQuery.length >= 9 && book.isbns?.length) {
    const isbnHit = book.isbns.some((isbn) =>
      cleanIsbnDigits(isbn).includes(isbnQuery),
    );
    if (isbnHit) return 0;
  }

  const queryTokens = tokenize(trimmed);
  if (queryTokens.length === 0) return 0;

  const titleFields = [
    book.title,
    book.titleRomanized ?? "",
    book.originalTitle ?? "",
    book.subtitle ?? "",
  ].filter(Boolean);

  const secondaryFields = [
    book.seriesName ?? "",
    ...book.authors,
    ...(book.tags ?? []),
    ...(book.isbns ?? []),
  ].filter(Boolean);

  const titleFolded = foldText(titleFields.join(" "));
  const titleKeys = tokenize(titleFields.join(" ")).map(phoneticKey);
  const secondaryFolded = foldText(secondaryFields.join(" "));
  const secondaryKeys = tokenize(secondaryFields.join(" ")).map(phoneticKey);

  let anyTitleHit = false;
  let firstTokenTitlePrefix = false;

  for (let i = 0; i < queryTokens.length; i++) {
    const token = queryTokens[i]!;
    const key = phoneticKey(token);
    const inTitle = tokenMatchesField(token, key, titleFolded, titleKeys);
    const inSecondary =
      !inTitle && tokenMatchesField(token, key, secondaryFolded, secondaryKeys);

    if (!inTitle && !inSecondary) return null;
    if (inTitle) {
      anyTitleHit = true;
      if (
        i === 0 &&
        (foldText(book.title).startsWith(token) ||
          (book.titleRomanized &&
            foldText(book.titleRomanized).startsWith(token)) ||
          (titleKeys[0] && key.length >= 2 && titleKeys[0].startsWith(key)))
      ) {
        firstTokenTitlePrefix = true;
      }
    }
  }

  if (firstTokenTitlePrefix) return 0;
  if (anyTitleHit) return 1;
  return 2;
}
