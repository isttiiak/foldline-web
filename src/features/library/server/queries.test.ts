import { describe, expect, test, vi } from "vitest";

import { getBook } from "@/features/books/server/queries";
import { fakeSupabase } from "@/test/fake-supabase";

import { parseLibraryParams } from "../query";
import { getLibrary } from "./queries";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => mocks);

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
