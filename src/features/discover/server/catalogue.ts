import "server-only";

import { after } from "next/server";
import type { z } from "zod";

import { inBanglaScript, withoutRepeats } from "@/features/metadata/merge";
import {
  mapOpenLibraryDoc,
  mapOpenLibraryDocs,
  olid,
  openLibraryPhotoUrl,
  openLibraryRecordUrl,
  openLibrarySearchUrl,
} from "@/features/metadata/providers/openlibrary";
import { clean } from "@/features/metadata/providers/normalize";
import { noteText } from "@/features/metadata/providers/notes";
import {
  type OpenLibraryAuthor,
  openLibraryAuthorSchema,
  openLibrarySearchDocSchema,
  openLibrarySearchSchema,
  openLibraryWorkSchema,
} from "@/features/metadata/schemas";
import type { OpenLibraryQuery } from "@/features/metadata/search";
import {
  cacheKey,
  FRESH_SECONDS,
  type ProviderOutcome,
  withStaleCache,
} from "@/features/metadata/server/cache";
import { userAgent } from "@/features/metadata/server/http";
import { type LookupDeps, lookupDeps } from "@/features/metadata/server/lookup";
import type { BookCandidate, LookupResult } from "@/features/metadata/types";
import { RATE_LIMITS } from "@/features/rate-limit/policies";

import { isComing, publishedOn } from "../published";
import type { Region } from "../regions";
import {
  type DiscoverRowId,
  ROW_MAX_PAGE,
  ROW_PAGE,
  rowQueries,
} from "../rows";
import type { AuthorDetails, BookDetails, DiscoverPage } from "../types";

export type CatalogueDeps = LookupDeps & {
  /** Run something once the answer has gone out. */
  later: (task: () => Promise<void>) => void;
  /** Wait before asking the shared budget again. */
  pause: (ms: number) => Promise<void>;
};

/** Browsing can wait a little longer than typing: the answer is kept for everyone. */
const SEARCH_MS = 20_000;
const BUDGET_TRIES = 6;
const BUDGET_PAUSE_MS = 700;
const MORE_BOOKS = 12;
const MAX_IN_A_ROW = 2;
const MAX_SUBJECTS = 12;

const catalogueDeps = (): CatalogueDeps => ({
  ...lookupDeps(),
  later: (task) => after(task),
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

/** One Open Library request, waiting its turn when several rows open at once. */
async function ask<S extends z.ZodType>(
  deps: CatalogueDeps,
  url: string,
  schema: S,
  timeoutMs?: number,
): Promise<ProviderOutcome<z.infer<S>>> {
  const contact = deps.openLibraryContact;
  if (!contact) return { status: "unavailable" };
  for (let attempt = 0; attempt < BUDGET_TRIES; attempt++) {
    if (attempt > 0) await deps.pause(BUDGET_PAUSE_MS);
    if (!(await deps.withinBudget(RATE_LIMITS.openLibrary))) continue;
    const result = await deps.fetchJson(
      url,
      schema,
      { "user-agent": userAgent(contact) },
      timeoutMs,
    );
    if (result.ok) return { status: "found", value: result.data };
    return {
      status: result.reason === "not_found" ? "not_found" : "unavailable",
    };
  }
  return { status: "unavailable" };
}

type Listed = { books: BookCandidate[]; full: boolean };

async function searchPage(
  deps: CatalogueDeps,
  query: OpenLibraryQuery,
  limit: number,
  page = 1,
): Promise<ProviderOutcome<Listed>> {
  const found = await ask(
    deps,
    openLibrarySearchUrl(query, limit, page),
    openLibrarySearchSchema,
    SEARCH_MS,
  );
  if (found.status !== "found") return found;
  const { docs } = found.value;
  return docs.length === 0
    ? { status: "not_found" }
    : {
        status: "found",
        value: {
          books: mapOpenLibraryDocs(docs, query.language),
          full: docs.length === limit,
        },
      };
}

function failed(outcome: { status: "not_found" | "unavailable" }) {
  return {
    ok: false as const,
    reason:
      outcome.status === "not_found"
        ? ("not_found" as const)
        : ("busy" as const),
  };
}

/** The same books, with an author's third and later ones after everybody else's. */
function spread(books: BookCandidate[]): BookCandidate[] {
  const counts = new Map<string, number>();
  const first: BookCandidate[] = [];
  const rest: BookCandidate[] = [];
  for (const book of books) {
    const author = book.authors[0]?.toLowerCase() ?? "";
    const count = (counts.get(author) ?? 0) + 1;
    counts.set(author, count);
    (author && count > MAX_IN_A_ROW ? rest : first).push(book);
  }
  return [...first, ...rest];
}

/**
 * One page of a Discover row, the same for every reader who sees that row. Books that
 * are not out yet belong to "coming soon" only, judged by today's date, not the cache's.
 */
export async function discoverRow(
  row: DiscoverRowId,
  region: Region | null,
  page: number,
  today: string,
  deps: CatalogueDeps = catalogueDeps(),
): Promise<LookupResult<DiscoverPage>> {
  const queries = rowQueries(row, region, today);
  if (queries.length === 0) return { ok: false, reason: "not_found" };
  const outcomes = await Promise.all(
    queries.map((query) =>
      withStaleCache(
        deps.store,
        "openlibrary",
        cacheKey("discover", `${page}|${query.language ?? ""}|${query.q}`),
        FRESH_SECONDS.row,
        () => searchPage(deps, query, ROW_PAGE, page),
        deps.later,
      ),
    ),
  );
  if (outcomes.every((outcome) => outcome.status === "unavailable")) {
    return { ok: false, reason: "busy" };
  }
  const found = outcomes.flatMap((outcome) =>
    outcome.status === "found" ? [outcome.value] : [],
  );
  const listed = withoutRepeats(
    found.flatMap((part) => part.books).map(inBanglaScript),
  );
  const books =
    row === "soon"
      ? listed
          .filter((book) => isComing(book.publishedDate, today))
          .sort((a, b) =>
            // A bare year or month says less, so it follows the dates within it.
            `${publishedOn(a.publishedDate)}~`.localeCompare(
              `${publishedOn(b.publishedDate)}~`,
            ),
          )
      : spread(listed.filter((book) => !isComing(book.publishedDate, today)));
  return {
    ok: true,
    value: {
      books,
      next:
        found.some((part) => part.full) && page < ROW_MAX_PAGE
          ? page + 1
          : null,
    },
  };
}

type FoundBook = { workId: string; book: BookCandidate; authorIds: string[] };

/** A work's card data, described by one of its editions if that one is asked for. */
async function findBook(
  deps: CatalogueDeps,
  workId: string,
  editionId: string | null,
): Promise<ProviderOutcome<FoundBook>> {
  const q = editionId ? `edition_key:${editionId}` : `key:"/works/${workId}"`;
  const found = await ask(
    deps,
    openLibrarySearchUrl({ q, sort: null, language: null }, 1),
    openLibrarySearchSchema,
    SEARCH_MS,
  );
  if (found.status !== "found") return found;
  const doc = openLibrarySearchDocSchema.safeParse(found.value.docs[0]);
  const book = doc.success ? mapOpenLibraryDoc(doc.data) : null;
  const foundId = doc.success ? olid(doc.data.key) : undefined;
  if (!doc.success || !book || !foundId) return { status: "not_found" };
  return {
    status: "found",
    value: { workId: foundId, book, authorIds: doc.data.author_key ?? [] },
  };
}

type WorkNotes = {
  description: string | null;
  subjects: string[];
  movedTo: string | null;
};

async function workNotes(
  deps: CatalogueDeps,
  workId: string,
): Promise<ProviderOutcome<WorkNotes>> {
  const found = await ask(
    deps,
    openLibraryRecordUrl("works", workId),
    openLibraryWorkSchema,
  );
  if (found.status !== "found") return found;
  const work = found.value;
  const moved =
    work.type?.key === "/type/redirect" ? olid(work.location) : null;
  return {
    status: "found",
    value: {
      description: noteText(work.description),
      subjects: tidySubjects(work.subjects),
      movedTo: moved ?? null,
    },
  };
}

/** Subjects a reader would recognise: each once, without catalogue codes. */
function tidySubjects(subjects: string[] | undefined): string[] {
  const seen = new Map<string, string>();
  for (const subject of subjects ?? []) {
    const name = clean(subject, 60);
    // "nyt:hardcover-fiction=2015-01-01", "Open Library Staff Picks"
    if (!name || /[:=_]|open library|accessible book/i.test(name)) continue;
    if (!seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()].slice(0, MAX_SUBJECTS);
}

/** Everything the catalogue says about one book. */
export async function bookDetails(
  workId: string,
  editionId: string | null,
  deps: CatalogueDeps = catalogueDeps(),
): Promise<LookupResult<BookDetails>> {
  const book = (work: string, edition: string | null) =>
    withStaleCache(
      deps.store,
      "openlibrary",
      cacheKey("book", edition ?? work),
      FRESH_SECONDS.details,
      () => findBook(deps, work, edition),
      deps.later,
    );
  const notes = (work: string) =>
    withStaleCache(
      deps.store,
      "openlibrary",
      cacheKey("work", work),
      FRESH_SECONDS.details,
      () => workNotes(deps, work),
      deps.later,
    );

  let [found, about] = await Promise.all([
    book(workId, editionId),
    notes(workId),
  ]);
  const movedTo = about.status === "found" ? about.value.movedTo : null;
  if (movedTo) about = await notes(movedTo);
  // An edition can be removed or merged: the work itself is the next best answer.
  if (found.status === "not_found" && (editionId || movedTo)) {
    found = await book(movedTo ?? workId, null);
  }
  if (found.status !== "found") return failed(found);
  // An edition of some other book is a made-up address.
  if (![workId, movedTo].includes(found.value.workId)) {
    return { ok: false, reason: "not_found" };
  }
  const extra = about.status === "found" ? about.value : null;
  return {
    ok: true,
    value: {
      workId: found.value.workId,
      book: inBanglaScript({
        ...found.value.book,
        description: extra?.description ?? null,
      }),
      subjects: extra?.subjects ?? [],
      authorIds: found.value.authorIds,
    },
  };
}

function wikipediaUrl(links: OpenLibraryAuthor["links"]): string | null {
  for (const { url } of links ?? []) {
    if (!URL.canParse(url)) continue;
    const parsed = new URL(url);
    if (/^([a-z-]+\.)?(m\.)?wikipedia\.org$/.test(parsed.hostname)) {
      parsed.protocol = "https:";
      return parsed.href;
    }
  }
  return null;
}

export async function authorDetails(
  authorId: string,
  deps: CatalogueDeps = catalogueDeps(),
): Promise<AuthorDetails | null> {
  const outcome = await withStaleCache<AuthorDetails>(
    deps.store,
    "openlibrary",
    cacheKey("author", authorId),
    FRESH_SECONDS.details,
    async () => {
      const found = await ask(
        deps,
        openLibraryRecordUrl("authors", authorId),
        openLibraryAuthorSchema,
      );
      if (found.status !== "found") return found;
      const author = found.value;
      const name = clean(author.name, 500);
      if (!name) return { status: "not_found" };
      return {
        status: "found",
        value: {
          id: authorId,
          name,
          bio: noteText(author.bio),
          born: clean(author.birth_date, 60),
          died: clean(author.death_date, 60),
          photoUrl: openLibraryPhotoUrl(author.photos?.find((id) => id > 0)),
          wikipediaUrl: wikipediaUrl(author.links),
        },
      };
    },
    deps.later,
  );
  return outcome.status === "found" ? outcome.value : null;
}

/** Other books by an author, in the language of the one being looked at if possible. */
export async function moreByAuthor(
  authorId: string,
  language: string | null,
  exceptWorkId: string,
  deps: CatalogueDeps = catalogueDeps(),
): Promise<BookCandidate[]> {
  const query = { q: `author_key:${authorId}`, sort: null, language };
  const outcome = await withStaleCache(
    deps.store,
    "openlibrary",
    cacheKey("discover", `by|${language ?? ""}|${authorId}`),
    FRESH_SECONDS.details,
    () => searchPage(deps, query, MORE_BOOKS + 1),
    deps.later,
  );
  if (outcome.status !== "found") return [];
  return withoutRepeats(outcome.value.books.map(inBanglaScript))
    .filter((book) => book.providerIds.openlibrary?.work !== exceptWorkId)
    .slice(0, MORE_BOOKS);
}
