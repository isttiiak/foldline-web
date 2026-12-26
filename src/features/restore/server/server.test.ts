import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Supabase } from "@/features/books/server/guard";
import type { FakeWrite } from "@/test/fake-supabase";
import { fakeSupabase } from "@/test/fake-supabase";

import { exportFile, FILE_USER, REFS } from "../__fixtures__/export";
import { bundleHere } from "../bundles";
import { readRestoreFile } from "../file";

vi.mock("server-only", () => ({}));

const { insertBooks } = await import("./insert");
const { restoreSetup } = await import("./setup");
const { restoreExtras } = await import("./extras");

const read = readRestoreFile(exportFile());
if (!read.ok) throw new Error("fixture");
const { file } = read;
/** The ids setup gave: the smart shelf's tag and the fields are not needed here. */
const bundles = file.books.map((book) =>
  bundleHere(book.bundle, {
    [REFS.manualShelf]: "55555555-5555-4555-8555-555555555555",
    [REFS.status]: "66666666-6666-4666-8666-666666666666",
  }),
);

const fake = (tables: Parameters<typeof fakeSupabase>[0]) => {
  const { client, writes } = fakeSupabase(tables);
  return { supabase: client as unknown as Supabase, writes };
};
const inserted = (writes: FakeWrite[], table: string) =>
  writes
    .filter((write) => write.table === table && write.kind === "insert")
    .flatMap((write) => write.values as Record<string, unknown>[]);

/** The authors the fixture needs, already here. */
const authors = [
  ...new Set(bundles.flatMap((b) => b.credits.map((c) => c.name))),
].map((name, n) => ({ id: `author-${n}`, name }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("books", () => {
  test("get new ids, and every link between their rows holds", async () => {
    const { supabase, writes } = fake({ authors });
    const result = await insertBooks(supabase, bundles, []);
    if (!result || result === "full") throw new Error("not inserted");

    const sent = JSON.stringify(writes);
    for (const old of [FILE_USER, ...Object.values(REFS)]) {
      expect(sent).not.toContain(old);
    }
    expect(sent).not.toContain("user_id");

    const works = inserted(writes, "works").map((row) => row.id);
    expect(works).toEqual(result.workIds);
    const editions = inserted(writes, "editions");
    const reads = inserted(writes, "reads");
    expect(result.editions[REFS.audioEdition]).toBe(editions[1]?.id);
    expect(reads[0]).toMatchObject({
      work_id: works[0],
      edition_id: editions[1]?.id,
      created_at: "2026-03-04T08:30:00+00:00",
    });
    for (const row of inserted(writes, "progress_events"))
      expect(row.read_id).toBe(reads[0]?.id);
    const copies = inserted(writes, "copies");
    for (const row of inserted(writes, "loans"))
      expect(row.copy_id).toBe(copies[0]?.id);
    expect(inserted(writes, "highlights")[1]).toMatchObject({
      read_id: reads[1]?.id,
    });
    expect(inserted(writes, "work_authors")).toHaveLength(5);
  });

  test("a highlight already here from the same source does not get in the way", async () => {
    const { supabase, writes } = fake({
      authors,
      highlights: [{ source_hash: "abc" }],
    });
    await insertBooks(supabase, bundles, []);
    expect(inserted(writes, "highlights")[0]).toMatchObject({
      note: "রেলগাড়ি",
      source_hash: null,
    });
  });

  test.each([
    "works",
    "work_authors",
    "editions",
    "reads",
    "progress_events",
    "shelf_items",
    "copies",
    "loans",
  ])("a failure at %s takes the whole request back", async (table) => {
    const tables = { authors, [table]: { error: "refused" } };
    const { supabase, writes } = fake(tables);
    expect(await insertBooks(supabase, bundles, [])).toBeNull();
    expect(writes.at(-1)).toMatchObject({ table: "works", kind: "delete" });
  });
});

describe("tags, statuses, fields and shelves", () => {
  test("are made when missing, and a smart shelf looks for the new tag", async () => {
    const { supabase, writes } = fake({});
    const { ids, created, problem } = await restoreSetup(supabase, file.setup);
    expect(problem).toBeNull();
    expect(created.tagIds).toHaveLength(2);
    expect(created.shelfIds).toHaveLength(2);
    expect(inserted(writes, "shelves")[1]?.query).toEqual({
      tag: ids[REFS.tag],
      status: ids[REFS.status],
      sort: "title",
    });
    expect(JSON.stringify(writes)).not.toContain(REFS.tag);
  });

  test("the reader's own with the same name are used as they are", async () => {
    const { supabase, writes } = fake({
      tags: [{ id: "my-tag", name: "SPARE" }],
      shelves: [{ id: "my-shelf", name: "By the  window", kind: "manual" }],
      custom_statuses: [{ id: "x", name: "Slowly", base_state: "planned" }],
      custom_fields: [{ id: "y", name: "How", kind: "text" }],
    });
    const { ids, created } = await restoreSetup(supabase, file.setup);
    expect(ids[REFS.spareTag]).toBe("my-tag");
    expect(ids[REFS.manualShelf]).toBe("my-shelf");
    // Same name, but it means something else here: left out, never changed.
    expect(ids[REFS.status]).toBeUndefined();
    expect(ids[REFS.choice]).toBeUndefined();
    expect(created.statusIds).toEqual([]);
    expect(created.shelfIds).toEqual([]);
    expect(writes.every((write) => write.kind === "insert")).toBe(true);
  });

  test("says what was made before it stopped", async () => {
    const { supabase } = fake({ shelves: { error: "down" } });
    expect((await restoreSetup(supabase, file.setup)).problem).toBe("generic");
  });
});

describe("goals, rules and profile", () => {
  const empty = {
    id: "me",
    bio: null,
    preferred_formats: [],
    favourite_genres: [],
    settings: { hide_stats: false },
  };

  test("fill what is empty and remember what was filled", async () => {
    const { supabase, writes } = fake({ profiles: [empty] });
    const { created } = await restoreExtras(supabase, "me", file.extras);
    expect(created.goalIds).toHaveLength(1);
    expect(created.ruleIds).toHaveLength(1);
    expect(created.profile).toEqual({
      bio: "Reads on trains.",
      preferred_formats: ["paperback", "audiobook"],
      favourite_genres: ["Poetry", "উপন্যাস"],
      rating_scale: "ten",
    });
    expect(writes.at(-1)).toMatchObject({
      table: "profiles",
      kind: "update",
      values: { settings: { hide_stats: false, rating_scale: "ten" } },
    });
  });

  test("change nothing the reader already has", async () => {
    const [goal] = file.extras.goals;
    const [rule] = file.extras.rules;
    const { supabase, writes } = fake({
      profiles: [
        {
          ...empty,
          bio: "Mine",
          preferred_formats: ["ebook"],
          favourite_genres: ["Crime"],
          settings: { rating_scale: "stars" },
        },
      ],
      reading_goals: [{ ...goal }],
      // The database keeps the details in an order of its own.
      automation_rules: [
        {
          ...rule,
          conditions: { format: null, tagId: REFS.tag, state: null },
          action: { shelfId: REFS.manualShelf, type: "add_to_shelf" },
        },
      ],
    });
    await restoreExtras(supabase, "me", file.extras);
    expect(writes).toEqual([]);
  });
});
