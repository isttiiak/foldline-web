import { getJson } from "@/features/books/metadata-client";

import type { Region } from "./regions";
import type { DiscoverRowId } from "./rows";
import type { DiscoverPage } from "./types";

export function fetchRow(
  row: DiscoverRowId,
  region: Region | null,
  page: number,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ row, page: String(page) });
  if (row === "region" && region) params.set("region", region);
  return getJson<DiscoverPage>(`/api/metadata/discover?${params}`, signal);
}
