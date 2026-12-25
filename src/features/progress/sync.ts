/** At most this many entries saved offline are sent in one go. */
export const PROGRESS_SYNC_BATCH = 50;

/**
 * What happens to an entry saved offline once the server has seen it:
 * stored (or stored before), turned away for good (the book is gone, the
 * number no longer fits), to try again later, or kept on the device because it
 * belongs to another reader.
 */
export type SyncOutcome = "logged" | "rejected" | "retry" | "kept";

/** Whether a queued entry names a reader other than the one signed in. */
export function isAnotherReaders(entry: unknown, userId: string): boolean {
  if (typeof entry !== "object" || entry === null) return false;
  const owner = (entry as { userId?: unknown }).userId;
  return typeof owner === "string" && owner !== userId;
}

/** The answer of `POST /api/progress`: one outcome per entry, in order. */
export type ProgressSyncResponse =
  | { ok: true; outcomes: SyncOutcome[] }
  | { ok: false; error: "unauthorized" | "rate_limited" | "invalid_input" };

/** Map a log result to what the offline queue should do with the entry. */
export function outcomeOf(result: {
  status: string;
  reason?: string;
}): SyncOutcome {
  if (result.status === "logged") return "logged";
  return result.reason === "generic" || result.reason === "rateLimited"
    ? "retry"
    : "rejected";
}
