import "server-only";

import { MAX_ROWS } from "@/lib/limits";

/** PostgREST returns at most 1,000 rows per request. */
export const POSTGREST_PAGE_SIZE = 1000;

export type PageResult<T> = {
  data: T[] | null;
  error: { message: string; code?: string } | null;
};

/** Split an array into fixed-size chunks (useful to avoid 414 URI Too Long on `.in()` / `.or()`). */
export function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/** Read every page of a PostgREST query (up to `maxRows`, the most a reader can have). */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  { pageSize = POSTGREST_PAGE_SIZE, maxRows = MAX_ROWS } = {},
): Promise<{ data: T[]; error: { message: string; code?: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { data: rows, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return { data: rows, error: null };
}
