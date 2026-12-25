/*
 * How much one reader can keep. The database enforces these (migration 0016);
 * the app only needs the ones it plans around.
 */

export const MAX_BOOKS = 10_000;
/** The most rows of any one kind (progress entries). */
export const MAX_ROWS = 100_000;
/** Undo snapshots: the oldest make way for new ones. */
export const MAX_UNDO_ENTRIES = 50;

/** Whether the database refused a row because the reader is at a limit. */
export function isLimitError(
  error: { code?: string } | null | undefined,
): boolean {
  return error?.code === "54000";
}
