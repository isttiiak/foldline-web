import { beforeEach, expect, test, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import type { ImportBookInput } from "../schemas";

const mocks = vi.hoisted(() => ({
  signedInClient: vi.fn(),
  runRules: vi.fn(),
  insertBatch: vi.fn(),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/features/automation/server/engine", () => ({
  runRules: mocks.runRules,
}));
vi.mock("@/features/books/server/guard", () => ({
  signedInClient: mocks.signedInClient,
  refreshLibrary: vi.fn(),
}));
vi.mock("@/features/books/server/queries", () => ({ getShelfKeys: vi.fn() }));
vi.mock("@/features/metadata/server/enrich", () => ({
  enrichEdition: vi.fn(),
}));
vi.mock("@/features/undo/server/undo", () => ({
  recordUndo: async () => ({ id: "undo", label: "" }),
}));
vi.mock("./insert", () => ({ insertBatch: mocks.insertBatch }));

const { importBooksAction } = await import("./actions");

const book: ImportBookInput = {
  title: "Piranesi",
  subtitle: null,
  authors: ["Susanna Clarke"],
  translators: [],
  seriesName: null,
  seriesPosition: null,
  isbn13: null,
  isbn10: null,
  format: "paperback",
  publisher: null,
  publishedDate: null,
  pageCount: null,
  durationMinutes: null,
  reads: [
    {
      state: "finished",
      started_on: null,
      finished_on: null,
      stopped_on: null,
      rating: null,
      reflection: null,
    },
  ],
  tags: [],
  owned: false,
  addedOn: null,
};

beforeEach(() => {
  mocks.runRules.mockReset();
  mocks.signedInClient.mockResolvedValue({
    supabase: fakeSupabase({}).client,
  });
});

test("imported books set off rules about added books", async () => {
  mocks.insertBatch.mockResolvedValue({
    workIds: ["one", "two"],
    editionsWithIsbn: [],
    createdAuthors: [],
    createdTags: [],
  });
  const result = await importBooksAction(
    { books: [book], undoId: null },
    "goodreads",
  );
  expect(result).toMatchObject({ status: "imported", added: 2 });
  expect(mocks.runRules).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
    trigger: "book_added",
    workIds: ["one", "two"],
  });
});

test("an import that failed sets off nothing", async () => {
  mocks.insertBatch.mockResolvedValue(null);
  const result = await importBooksAction(
    { books: [book], undoId: null },
    "goodreads",
  );
  expect(result.status).toBe("error");
  expect(mocks.runRules).not.toHaveBeenCalled();
});

test("an import into a full library says so", async () => {
  mocks.insertBatch.mockResolvedValue("full");
  expect(
    await importBooksAction({ books: [book], undoId: null }, "goodreads"),
  ).toEqual({ status: "error", reason: "tooMany" });
  expect(mocks.runRules).not.toHaveBeenCalled();
});
