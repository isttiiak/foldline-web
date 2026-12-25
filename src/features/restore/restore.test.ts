import { describe, expect, test, vi } from "vitest";

import {
  exportFile,
  exportTables,
  FILE_USER,
  REFS,
} from "./__fixtures__/export";
import { booksToRestore, bundleHere, requests, rulesHere } from "./bundles";
import { readRestoreFile, type RestoreFile } from "./file";
import { type RestoreServer, runRestore } from "./run";
import { restoreBooksSchema, extrasSchema, setupSchema } from "./schemas";

function read(text: string): RestoreFile {
  const result = readRestoreFile(text);
  if (!result.ok) throw new Error(result.reason);
  return result.file;
}

const NEW = {
  [REFS.tag]: "11111111-1111-4111-8111-111111111111",
  [REFS.manualShelf]: "22222222-2222-4222-8222-222222222222",
  [REFS.status]: "33333333-3333-4333-8333-333333333333",
  [REFS.field]: "44444444-4444-4444-8444-444444444444",
};

describe("reading a file", () => {
  test("finds everything in a whole export", () => {
    const file = read(exportFile());
    expect(file.skipped).toBe(0);
    expect(file.counts).toEqual({
      books: 3,
      reads: 3,
      progress: 2,
      highlights: 2,
      tags: 2,
      shelves: 2,
      goals: 1,
      rules: 1,
    });
    const [bangla, reread] = file.books.map((book) => book.bundle);
    expect(bangla).toMatchObject({
      work: { title: "পথের পাঁচালী", series_position: 1.5 },
      credits: [
        { name: "বিভূতিভূষণ বন্দ্যোপাধ্যায়", role: "author" },
        { name: "Tom Hale", role: "translator" },
      ],
      tags: [REFS.tag],
      shelves: [REFS.manualShelf],
    });
    expect(bangla?.reads[0]?.progress).toHaveLength(2);
    expect(bangla?.copies[0]?.loans).toHaveLength(2);
    expect(reread?.reads.map((r) => r.row.edition_ref)).toEqual([
      REFS.rereadEdition,
      null,
    ]);
    expect(file.extras.profile).toEqual({
      bio: "Reads on trains.",
      preferred_formats: ["paperback", "audiobook"],
      favourite_genres: ["Poetry", "উপন্যাস"],
      rating_scale: "ten",
    });
  });

  test("the old account appears nowhere in what is sent", () => {
    const file = read(exportFile());
    const sent = JSON.stringify([
      file.setup,
      file.books.map((book) => book.bundle),
      file.extras,
    ]);
    expect(sent).not.toContain(FILE_USER);
    expect(sent).not.toContain("user_id");
    expect(sent).not.toContain("cover_storage_path");
  });

  test.each([
    ["not json", "Title,Author\n1,2", "unknown"],
    ["another app's json", '{"books": []}', "unknown"],
    ["no version", exportFile({}, { version: "1" }), "unknown"],
    ["a list", "[]", "unknown"],
    ["a newer version", exportFile(exportTables(), { version: 2 }), "newer"],
    ["an empty account", exportFile({ works: [] }), "empty"],
  ])("refuses %s", (_, text, reason) => {
    expect(readRestoreFile(text)).toEqual({ ok: false, reason });
  });

  test("an older export without newer tables still opens", () => {
    const { highlights, automation_rules, ...older } = exportTables();
    void highlights;
    void automation_rules;
    const file = read(exportFile(older));
    expect(file.skipped).toBe(0);
    expect(file.counts).toMatchObject({ books: 3, highlights: 0, rules: 0 });
  });

  test("a damaged row is left out and counted; the rest comes back", () => {
    const tables = exportTables();
    tables.works[2]!.title = "  ";
    tables.progress_events[0]!.value = -4;
    tables.highlights[0]!.created_at = "yesterday";
    (tables.reading_goals as unknown[]).push(null);
    const file = read(exportFile(tables));
    expect(file.counts).toMatchObject({
      books: 2,
      progress: 1,
      highlights: 1,
      goals: 1,
    });
    // The four above, and what hung on the book: a credit, an edition, a shelf place.
    expect(file.skipped).toBe(7);
  });

  test("links to rows that are not there are dropped, never the book", () => {
    const tables = exportTables();
    tables.tags = [];
    tables.custom_statuses = [];
    tables.reads[1]!.edition_id = REFS.banglaEdition;
    const file = read(exportFile(tables));
    expect(file.counts.books).toBe(3);
    expect(file.books[0]?.bundle.tags).toEqual([]);
    expect(file.books[0]?.bundle.reads[0]?.row.custom_status_id).toBeNull();
    expect(file.books[1]?.bundle.reads[0]?.row.edition_ref).toBeNull();
  });

  test("values the database would refuse are put right or left out", () => {
    const tables = exportTables();
    tables.editions[0]!.cover_url = "https://tracker.example.com/pixel.gif";
    tables.editions[0]!.isbn_13 = "123";
    tables.reads[1]!.started_on = "2026-02-01";
    tables.loans[0]!.returned_on = null;
    tables.reading_goals[0]!.starts_on = "2026-02-30";
    const file = read(exportFile(tables));
    expect(file.books[0]?.bundle.editions[0]).toMatchObject({
      cover_url: null,
      isbn_13: null,
    });
    expect(file.books[1]?.bundle.reads[0]?.row.started_on).toBeNull();
    expect(file.books[0]?.bundle.copies[0]?.loans).toHaveLength(1);
    expect(file.counts.goals).toBe(0);
  });

  test("reads a file with 2,000 books quickly", () => {
    const one = exportTables();
    const copy = <T extends { id: string }>(row: T, n: number, k: number) => ({
      ...row,
      id: `00000000-0000-4000-9${k}00-${String(n).padStart(12, "0")}`,
    });
    const numbers = Array.from({ length: 2000 }, (_, n) => n);
    const works = numbers.map((n) => copy(one.works[1]!, n, 1));
    const editions = numbers.map((n) => ({
      ...copy(one.editions[2]!, n, 2),
      work_id: works[n]!.id,
    }));
    const reads = numbers.map((n) => ({
      ...copy(one.reads[1]!, n, 3),
      work_id: works[n]!.id,
      edition_id: editions[n]!.id,
    }));
    const events = numbers.flatMap((n) =>
      Array.from({ length: 10 }, (_, i) => ({
        ...copy(one.progress_events[0]!, n * 10 + i, 4),
        read_id: reads[n]!.id,
      })),
    );
    const text = exportFile({
      works,
      editions,
      reads,
      progress_events: events,
    });
    const started = performance.now();
    const file = read(text);
    const sent = requests(file.books.map((book) => book.bundle));
    const took = performance.now() - started;
    expect(file.counts).toMatchObject({ books: 2000, progress: 20_000 });
    expect(sent.flat()).toHaveLength(2000);
    expect(took).toBeLessThan(15_000);
  });
});

describe("what goes to the server", () => {
  test("passes the server's own checks, pointing at what is here", () => {
    const file = read(exportFile());
    const books = file.books.map((book) => bundleHere(book.bundle, NEW));
    expect(setupSchema.safeParse({ ...file.setup, undoId: null }).success).toBe(
      true,
    );
    expect(restoreBooksSchema.safeParse({ books, undoId: null }).success).toBe(
      true,
    );
    const rules = rulesHere(file.extras.rules, NEW);
    expect(
      extrasSchema.safeParse({ ...file.extras, rules, undoId: null }).success,
    ).toBe(true);

    expect(books[0]?.tags).toEqual([NEW[REFS.tag]]);
    expect(books[0]?.shelves).toEqual([NEW[REFS.manualShelf]]);
    expect(books[0]?.reads[0]?.row.custom_status_id).toBe(NEW[REFS.status]);
    // The other field did not come back, so its value has nowhere to go.
    expect(books[0]?.work.custom_values).toEqual({
      [NEW[REFS.field]!]: "Aunt",
    });
    expect(rules[0]).toMatchObject({
      conditions: { tagId: NEW[REFS.tag] },
      action: { shelfId: NEW[REFS.manualShelf] },
      enabled: false,
    });
  });

  test("a rule whose shelf did not come back is left out", () => {
    const { rules } = read(exportFile()).extras;
    expect(rulesHere(rules, { [REFS.tag]: NEW[REFS.tag]! })).toEqual([]);
  });

  test("books already here are left alone, by ISBN or by title and author", () => {
    const { books } = read(exportFile());
    const titles = (here: { isbns: string[]; keys: string[] }) =>
      booksToRestore(books, here).map((book) => book.bundle.work.title);
    expect(titles({ isbns: [], keys: [] })).toHaveLength(3);
    expect(titles({ isbns: ["9780143039662"], keys: [] })).toEqual([
      "The Long Way, Twice",
      "Plain Book",
    ]);
    expect(titles({ isbns: [], keys: [books[2]!.key] })).not.toContain(
      "Plain Book",
    );
  });

  test("requests stay under their limits and keep every book in order", () => {
    const { bundle } = read(exportFile()).books[2]!;
    const big = {
      ...bundle,
      work: { ...bundle.work, description: "x".repeat(20_000) },
    };
    const books = Array.from({ length: 250 }, (_, n) => ({
      ...(n < 120 ? big : bundle),
      tags: [String(n)],
    }));
    const sent = requests(books);
    expect(sent.flat()).toEqual(books);
    for (const request of sent) {
      expect(request.length).toBeLessThanOrEqual(100);
      expect(JSON.stringify(request).length).toBeLessThan(900 * 1024);
    }
  });
});

describe("running a restore", () => {
  const file = read(exportFile());

  function server(books?: RestoreServer["books"]) {
    return {
      setup: vi.fn<RestoreServer["setup"]>(async () => ({
        status: "saved",
        ids: NEW,
        undoId: "undo",
        problem: null,
      })),
      books: vi.fn<RestoreServer["books"]>(
        books ??
          (async () => ({
            status: "restored",
            added: 3,
            alreadyThere: 0,
            editions: { a: "b" },
            undoId: "undo",
          })),
      ),
      extras: vi.fn<RestoreServer["extras"]>(async () => ({
        status: "saved",
        undoId: "undo",
        problem: null,
      })),
    };
  }

  test("goes in order and shares one undo", async () => {
    const steps = server();
    const progress = vi.fn();
    const outcome = await runRestore(steps, file, file.books, progress);
    expect(outcome).toEqual({
      added: 3,
      undoId: "undo",
      editions: { a: "b" },
      stopped: null,
    });
    expect(progress).toHaveBeenLastCalledWith(3);
    expect(steps.books.mock.calls[0]?.[0]).toMatchObject({ undoId: "undo" });
    expect(steps.extras.mock.calls[0]?.[0]).toMatchObject({ undoId: "undo" });
  });

  test("stops at a problem, keeps what came back, and carries on later", async () => {
    const down = server(async () => {
      throw new Error("offline");
    });
    const first = await runRestore(down, file, file.books, () => {});
    expect(first).toMatchObject({ stopped: "failed", undoId: "undo" });
    expect(down.extras).not.toHaveBeenCalled();

    const again = server();
    const second = await runRestore(again, file, file.books, () => {}, {
      ...first,
      editions: { first: "try" },
    });
    expect(again.setup.mock.calls[0]?.[0]).toMatchObject({ undoId: "undo" });
    expect(second).toMatchObject({
      stopped: null,
      editions: { first: "try", a: "b" },
    });
  });

  test("says when the library is full", async () => {
    const full = server(async () => ({
      status: "error",
      reason: "tooMany",
    }));
    expect(await runRestore(full, file, file.books, () => {})).toMatchObject({
      stopped: "full",
      undoId: "undo",
    });
  });
});
