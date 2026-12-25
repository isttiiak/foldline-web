import { expect, test, vi } from "vitest";

import type { Supabase } from "@/features/books/server/guard";
import { MAX_UNDO_ENTRIES } from "@/lib/limits";
import { fakeSupabase } from "@/test/fake-supabase";

import { emptyBulk } from "../schemas";

vi.mock("server-only", () => ({}));
const { recordUndo } = await import("./undo");

const record = (kept: number) => {
  const { client, writes } = fakeSupabase({
    undo_entries: Array.from({ length: kept }, (_, n) => ({
      id: `entry-${n}`,
      kind: "bulk",
      payload: {},
    })),
  });
  // The first read asks for expired snapshots: there are none here.
  const from = client.from;
  let reads = 0;
  client.from = (table) => {
    reads += 1;
    return reads === 1 ? fakeSupabase({}).client.from(table) : from(table);
  };
  return recordUndo(
    client as unknown as Supabase,
    "bulk",
    "x",
    emptyBulk(),
  ).then(() => writes.map((write) => write.kind));
};

test("makes room for a new snapshot only when there is none", async () => {
  expect(await record(MAX_UNDO_ENTRIES - 1)).toEqual(["insert"]);
  expect(await record(MAX_UNDO_ENTRIES)).toEqual(["delete", "insert"]);
});
