import { describe, expect, test, vi } from "vitest";

import { getBook } from "@/features/books/server/queries";
import { fakeSupabase } from "@/test/fake-supabase";

import { type LibraryParams, PAGE_SIZE, parseLibraryParams } from "../query";
import { getLibrary } from "./queries";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => mocks);

/** A made-up shelf: every seventh book is finished, every third is an ebook. */
function shelf(count: number) {
  return Array.from({ length: count }, (_, n) => {
    const at = new Date(Date.UTC(2020, 0, 1) + n * 3_600_000).toISOString();
    const finished = n % 7 === 0;
    return {
      id: `work-${n}`,
      title: `Book ${n}`,
      title_romanized: null,
      original_title: null,
      subtitle: n === 5 ? "A quiet lighthouse" : null,
      series_name: n % 10 === 0 ? "Decades" : null,
      series_position: n % 10 === 0 ? String(n / 10) : null,
      created_at: at,
      work_authors: [
        { position: 0, role: "author", authors: { name: `Writer ${n % 50}` } },
      ],
      editions: [
        {
          id: `edition-${n}`,
          format: n % 3 === 0 ? "ebook" : "paperback",
          isbn_10: null,
          isbn_13: `978${String(n).padStart(10, "0")}`,
          page_count: 300,
          duration_minutes: null,
          cover_url: `https://covers.openlibrary.org/b/id/${n}-L.jpg`,
          cover_storage_path: null,
          cover_design: null,
          field_locks: [],
          created_at: at,
        },
      ],
      reads: [
        {
          id: `read-${n}`,
          state: finished ? "finished" : "reading",
          edition_id: `edition-${n}`,
          rating: finished ? (n % 10) + 1 : null,
          reflection: "A thought about this book. ".repeat(20),
          custom_status_id: n % 4 === 0 ? STATUS : null,
          created_at: at,
          started_on: "2020-01-01",
          finished_on: finished ? at.slice(0, 10) : null,
          stopped_on: null,
          progress_events: [
            { unit: "page", value: "30", fraction: "0.1", occurred_at: at },
          ],
        },
      ],
    };
  }).reverse();
}

const STATUS = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a01";
const TAG = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a02";
const SHELF = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a03";

async function library(params: Partial<LibraryParams>, count = 1200) {
  const fake = fakeSupabase({
    works: shelf(count),
    tags: [{ id: TAG, name: "seaside", tone: null }],
    work_tags: [{ work_id: "work-8", tag_id: TAG }],
    shelf_items: [{ work_id: "work-9", shelf_id: SHELF }],
  });
  mocks.createClient.mockResolvedValue(fake.client);
  const result = await getLibrary({ ...parseLibraryParams({}), ...params });
  return { ...result, reads: fake.reads };
}

const titles = (result: { books: { title: string }[] }) =>
  result.books.map((book) => book.title);

describe("a big library", () => {
  test("only the books on screen are read in full", async () => {
    const { books, total, reads } = await library({});
    expect(total).toBe(1200);
    expect(books).toHaveLength(PAGE_SIZE);
    const inFull = reads
      .flatMap((read) => read.rows)
      .filter((row) => JSON.stringify(row).includes("reflection"));
    expect(inFull).toHaveLength(PAGE_SIZE);
    expect(books[0]).toMatchObject({
      title: "Book 1199",
      authors: ["Writer 49"],
      coverSrc: "https://covers.openlibrary.org/b/id/1199-L.jpg",
      state: "reading",
      fraction: 0.1,
      pageCount: 300,
      lastProgress: { unit: "page", value: 30, fraction: 0.1 },
    });
  });

  test("Show more reaches the last book", async () => {
    const { books, hasMore } = await library({ pages: 20 });
    expect(books).toHaveLength(1200);
    expect(books.at(-1)?.title).toBe("Book 0");
    expect(hasMore).toBe(false);
  });

  test("counts, filters and orders cover books that are not on screen", async () => {
    const finished = await library({ state: "finished", sort: "finished" });
    expect(finished.total).toBe(172);
    expect(finished.counts).toMatchObject({ all: 1200, finished: 172 });
    expect(finished.seriesNames).toEqual(["Decades"]);
    expect((await library({ format: "ebook" })).total).toBe(400);
    expect((await library({ status: STATUS })).total).toBe(300);
    expect(titles(await library({ series: "Decades" })).slice(0, 2)).toEqual([
      "Book 0",
      "Book 10",
    ]);
    expect((await library({ sort: "author" })).books[0]?.authors).toEqual([
      "Writer 0",
    ]);
  });

  test("tags, shelves and search still find books", async () => {
    expect(titles(await library({ tag: TAG }))).toEqual(["Book 8"]);
    expect(titles(await library({ shelf: SHELF }))).toEqual(["Book 9"]);
    expect(titles(await library({ q: "lighthouse" }))).toEqual(["Book 5"]);
    expect(titles(await library({ q: "seaside" }))).toEqual(["Book 8"]);
    expect(titles(await library({ q: "9780000000042" }))).toEqual(["Book 42"]);
  });
});

const down = { error: "fetch failed" };

describe("a failed read never looks like missing books", () => {
  test("the library throws when books cannot be read", async () => {
    mocks.createClient.mockResolvedValue(fakeSupabase({ works: down }).client);
    await expect(getLibrary(parseLibraryParams({}))).rejects.toThrow(
      "fetch failed",
    );
  });

  test("the library is empty only when the shelf really is", async () => {
    mocks.createClient.mockResolvedValue(fakeSupabase({ works: [] }).client);
    await expect(getLibrary(parseLibraryParams({}))).resolves.toMatchObject({
      books: [],
      hasBooks: false,
    });
  });

  test("a book throws when it cannot be read, and is null when it is gone", async () => {
    mocks.createClient.mockResolvedValue(fakeSupabase({ works: down }).client);
    await expect(getBook("a")).rejects.toThrow("fetch failed");
    mocks.createClient.mockResolvedValue(fakeSupabase({ works: [] }).client);
    await expect(getBook("b")).resolves.toBeNull();
  });
});
