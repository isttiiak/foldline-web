import { type FileBook, type RestoreFile } from "./file";
import { bundleHere, type IdMap, requests, rulesHere } from "./bundles";
import type {
  RestoreBooksResult,
  RestoreExtrasResult,
  RestoreSetupResult,
} from "./server/actions";

/** The server's side of a restore (its actions, or stand-ins in a test). */
export type RestoreServer = {
  setup: (input: unknown) => Promise<RestoreSetupResult>;
  books: (input: unknown) => Promise<RestoreBooksResult>;
  extras: (input: unknown) => Promise<RestoreExtrasResult>;
};

export type RestoreOutcome = {
  added: number;
  undoId: string | null;
  /** Ids in the file to the editions made, for the photos. */
  editions: IdMap;
  /** Why it stopped before the end. What came back stays and can be undone. */
  stopped: "failed" | "full" | null;
};

/**
 * Bring a file back: what books hang on first, then the books, then the rest. `before`
 * is what an attempt that stopped had done: this one carries on from it.
 */
export async function runRestore(
  server: RestoreServer,
  file: RestoreFile,
  books: FileBook[],
  onProgress: (sent: number) => void,
  before: Pick<RestoreOutcome, "undoId" | "editions"> | null = null,
): Promise<RestoreOutcome> {
  const outcome: RestoreOutcome = {
    added: 0,
    undoId: before?.undoId ?? null,
    editions: { ...before?.editions },
    stopped: null,
  };
  const stop = (reason: string): RestoreOutcome => ({
    ...outcome,
    stopped: reason === "tooMany" ? "full" : "failed",
  });

  try {
    const setup = await server.setup({
      ...file.setup,
      undoId: outcome.undoId,
    });
    if (setup.status === "error") return stop(setup.reason);
    outcome.undoId = setup.undoId;
    if (setup.problem) return stop(setup.problem);

    let sent = 0;
    const bundles = books.map((book) => bundleHere(book.bundle, setup.ids));
    for (const request of requests(bundles)) {
      const saved = await server.books({
        books: request,
        undoId: outcome.undoId,
      });
      if (saved.status === "error") return stop(saved.reason);
      outcome.undoId = saved.undoId;
      outcome.added += saved.added;
      Object.assign(outcome.editions, saved.editions);
      sent += request.length;
      onProgress(sent);
    }

    const extras = await server.extras({
      ...file.extras,
      rules: rulesHere(file.extras.rules, setup.ids),
      undoId: outcome.undoId,
    });
    if (extras.status === "error") return stop(extras.reason);
    outcome.undoId = extras.undoId;
    return extras.problem ? stop(extras.problem) : outcome;
  } catch {
    // The connection dropped.
    return stop("generic");
  }
}
