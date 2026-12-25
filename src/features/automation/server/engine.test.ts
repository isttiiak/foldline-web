import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Supabase } from "@/features/books/server/guard";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { booksChanged, noChanges, previewRules, runRules, runRulesOnLibrary } =
  await import("./engine");

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SHELF = id(9001);
const GONE = id(9002);
const TAG = id(9003);

function rule(over: Record<string, unknown> = {}) {
  return {
    id: id(1),
    name: "Shelve finished books",
    trigger: "read_state_changed",
    conditions: { state: "finished" },
    action: { type: "add_to_shelf", shelfId: SHELF },
    enabled: true,
    created_at: "2026-10-01T00:00:00Z",
    ...over,
  };
}

function work(n: number, over: Record<string, unknown> = {}) {
  return {
    id: id(n),
    editions: [],
    reads: [
      {
        id: `read-${n}`,
        state: "finished",
        edition_id: null,
        created_at: "2026-10-01T00:00:00Z",
        started_on: null,
        finished_on: null,
        stopped_on: null,
      },
    ],
    work_tags: [] as { tag_id: string }[],
    shelf_items: [] as { shelf_id: string }[],
    ...over,
  };
}

function library(
  tables: Parameters<typeof fakeSupabase>[0],
): ReturnType<typeof fakeSupabase> & { supabase: Supabase } {
  const fake = fakeSupabase({
    shelves: [{ id: SHELF, kind: "manual" }],
    tags: [{ id: TAG }],
    ...tables,
  });
  return { ...fake, supabase: fake.client as unknown as Supabase };
}

const finished = { trigger: "read_state_changed" } as const;

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("runRules", () => {
  test("acts on the given books only and returns what it changed", async () => {
    const { supabase, writes } = library({
      automation_rules: [rule()],
      works: [
        work(1),
        work(2, { shelf_items: [{ shelf_id: SHELF }] }),
        work(3),
      ],
    });
    const changes = await runRules(supabase, {
      ...finished,
      workIds: [id(1), id(2)],
    });
    expect(changes).toEqual({
      ...noChanges(),
      addedShelfItems: [{ work_id: id(1), shelf_id: SHELF }],
    });
    expect(writes).toHaveLength(1);
  });

  test("a rule stays quiet when something else happened", async () => {
    const { supabase, writes } = library({
      automation_rules: [rule()],
      works: [work(1)],
    });
    for (const trigger of ["book_tagged", "book_added"] as const) {
      expect(await runRules(supabase, { trigger, workIds: [id(1)] })).toEqual(
        noChanges(),
      );
    }
    expect(writes).toEqual([]);
  });

  test("changing an earlier read of a book leaves the book alone", async () => {
    const { supabase, writes } = library({
      automation_rules: [rule()],
      works: [work(1)],
    });
    const event = { ...finished, workIds: [id(1)] };
    await runRules(supabase, { ...event, readId: "earlier" });
    expect(writes).toEqual([]);
    await runRules(supabase, { ...event, readId: "read-1" });
    expect(writes).toHaveLength(1);
  });

  test("a rule whose shelf is gone does not stop the others", async () => {
    const { supabase } = library({
      automation_rules: [
        rule({ action: { type: "add_to_shelf", shelfId: GONE } }),
        rule({ id: id(2), action: { type: "add_tag", tagId: TAG } }),
      ],
      works: [work(1)],
    });
    expect(await runRules(supabase, { ...finished, workIds: [id(1)] })).toEqual(
      {
        ...noChanges(),
        addedTags: [{ work_id: id(1), tag_id: TAG }],
      },
    );
  });

  test("a failure is logged and never reaches the reader's own change", async () => {
    const { supabase } = library({
      automation_rules: [rule()],
      works: { error: "down" },
    });
    await expect(
      runRules(supabase, { ...finished, workIds: [id(1)] }),
    ).resolves.toEqual(noChanges());
    expect(logged).toHaveBeenCalled();
  });
});

describe("run rules now", () => {
  const works = Array.from({ length: 1200 }, (_, n) => work(n));

  test("the preview counts every book, past 1,000, and writes nothing", async () => {
    const { supabase, writes } = library({ automation_rules: [rule()], works });
    expect(booksChanged(await previewRules(supabase))).toBe(1200);
    expect(writes).toEqual([]);
  });

  test("running returns every change, and counts a book once", async () => {
    const { supabase } = library({
      automation_rules: [
        rule(),
        rule({ id: id(2), action: { type: "add_tag", tagId: TAG } }),
        rule({ id: id(3), enabled: false, trigger: "book_added" }),
      ],
      works,
    });
    const changes = await runRulesOnLibrary(supabase);
    expect(changes.addedTags).toHaveLength(1200);
    expect(changes.addedShelfItems).toHaveLength(1200);
    expect(booksChanged(changes)).toBe(1200);
  });

  test("says so when the library cannot be read", async () => {
    const { supabase } = library({
      automation_rules: [rule()],
      works: { error: "down" },
    });
    await expect(previewRules(supabase)).rejects.toThrow("down");
  });
});
