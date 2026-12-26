import { expect, test, vi } from "vitest";

import type { Supabase } from "@/features/books/server/guard";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("server-only", () => ({}));
const { addToImportUndo } = await import("./import-undo");
const { replayUndo } = await import("./undo");

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const entry = (payload: object) => ({
  id: id(1),
  kind: "import",
  expires_at: "2999-01-01T00:00:00Z",
  payload: { workIds: [id(2)], ...payload },
});

function fake(tables: Parameters<typeof fakeSupabase>[0]) {
  const { client, writes } = fakeSupabase(tables);
  const remove = vi.fn(async () => ({ error: null }));
  const supabase = { ...client, storage: { from: () => ({ remove }) } };
  return { supabase: supabase as unknown as Supabase, writes, remove };
}
const deleted = (writes: { table: string; kind: string }[]) =>
  writes.filter((w) => w.kind === "delete").map((w) => w.table);

test("later parts join the first one's entry", async () => {
  const { supabase, writes } = fake({ undo_entries: [entry({})] });
  expect(
    await addToImportUndo(supabase, id(1), "x", {
      workIds: [id(3)],
      goalIds: [id(4)],
      profile: { bio: "Hi" },
    }),
  ).toBe(id(1));
  expect(writes[0]?.values).toMatchObject({
    payload: {
      workIds: [id(2), id(3)],
      goalIds: [id(4)],
      tagIds: [],
      profile: { bio: "Hi" },
    },
  });
});

test("undoing removes cover files too, and keeps what other books use", async () => {
  const { supabase, writes, remove } = fake({
    undo_entries: [
      entry({
        tagIds: [id(5)],
        shelfIds: [id(6)],
        statusIds: [id(7)],
        fieldIds: [id(8)],
      }),
    ],
    editions: [{ work_id: id(2), cover_storage_path: "me/cover.webp" }],
    // Other books still use the tag and the field.
    work_tags: [{ tag_id: id(5) }],
    works: [{ id: id(9), custom_values: { [id(8)]: "kept" } }],
  });
  expect(await replayUndo(supabase, id(1))).toBe(true);
  expect(remove).toHaveBeenCalledWith(["me/cover.webp"]);
  expect(deleted(writes)).toEqual([
    "works",
    "shelves",
    "custom_statuses",
    "undo_entries",
  ]);
});

test("a detail the reader changed since stays", async () => {
  const { supabase, writes } = fake({
    undo_entries: [entry({ profile: { bio: "Old", rating_scale: "ten" } })],
    profiles: [
      {
        id: "me",
        bio: "New words",
        preferred_formats: [],
        favourite_genres: [],
        settings: { rating_scale: "ten", hide_stats: true },
      },
    ],
  });
  await replayUndo(supabase, id(1));
  const update = writes.find((write) => write.table === "profiles");
  expect(update?.values).toEqual({ settings: { hide_stats: true } });
});
