import type { BookCandidate } from "@/features/metadata/types";

import type { DiscoverRowId } from "./rows";

export const DISCOVER_PATH = "/app/add?tab=discover";

export function rowHref(row: DiscoverRowId): string {
  return `${DISCOVER_PATH}&row=${row}`;
}

/** The details page of a book, described by the edition it was found as. */
export function detailsHref(ids: {
  work?: string;
  edition?: string;
}): string | null {
  if (!ids.work) return null;
  const edition = ids.edition ? `?edition=${ids.edition}` : "";
  return `/app/discover/${ids.work}${edition}`;
}

export function candidateHref(book: BookCandidate): string | null {
  return detailsHref(book.providerIds.openlibrary ?? {});
}
