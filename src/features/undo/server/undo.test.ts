import { beforeEach, describe, expect, test, vi } from "vitest";

import type { Supabase } from "@/features/books/server/guard";

vi.mock("server-only", () => ({}));
vi.mock("@/features/books/server/authors", () => ({
  pruneAuthors: vi.fn(),
}));
vi.mock("@/features/books/server/covers", () => ({
  removeCoverFiles: vi.fn(),
}));

const { replayUndo } = await import("./undo");

const ENTRY_ID = "00000000-0000-4000-8000-000000000001";
const TAG_ID = "00000000-0000-4000-8000-000000000002";
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("replayUndo", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  test("chunks .or() and .in() deletes and deletes undo_entries only after replay succeeds", async () => {
    const orCalls: string[] = [];
    const inCalls: { table: string; ids: string[] }[] = [];
    const undoDeletes: string[] = [];

    const payload = {
      reads: [],
      createdReads: Array.from({ length: 120 }, (_, i) => uuid(i + 1)),
      addedTags: Array.from({ length: 60 }, (_, i) => ({
        work_id: uuid(i + 1000),
        tag_id: TAG_ID,
      })),
      createdTags: [],
      removedTags: [],
      addedShelfItems: [],
      removedShelfItems: [],
    };

    const supabase = {
      from(table: string) {
        if (table === "undo_entries") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: ENTRY_ID,
                    kind: "bulk",
                    payload,
                    expires_at: "2099-01-01T00:00:00Z",
                  },
                  error: null,
                }),
              }),
            }),
            delete: () => ({
              eq: async (_col: string, id: string) => {
                undoDeletes.push(id);
                return { error: null };
              },
            }),
          };
        }
        return {
          delete: () => ({
            in: async (_col: string, ids: string[]) => {
              inCalls.push({ table, ids });
              return { error: null };
            },
            or: async (filter: string) => {
              orCalls.push(filter);
              return { error: null };
            },
          }),
        };
      },
    } as unknown as Supabase;

    await expect(replayUndo(supabase, ENTRY_ID)).resolves.toBe(true);
    expect(inCalls.map((c) => c.ids.length)).toEqual([100, 20]);
    expect(orCalls).toHaveLength(3);
    expect(orCalls.map((f) => f.split("and(").length - 1)).toEqual([
      25, 25, 10,
    ]);
    expect(undoDeletes).toEqual([ENTRY_ID]);
  });

  test("keeps the undo_entries row when a replay step fails", async () => {
    const undoDeletes: string[] = [];

    const supabase = {
      from(table: string) {
        if (table === "undo_entries") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: ENTRY_ID,
                    kind: "bulk",
                    payload: {
                      reads: [],
                      createdReads: [uuid(1)],
                      addedTags: [],
                      createdTags: [],
                      removedTags: [],
                      addedShelfItems: [],
                      removedShelfItems: [],
                    },
                    expires_at: "2099-01-01T00:00:00Z",
                  },
                  error: null,
                }),
              }),
            }),
            delete: () => ({
              eq: async (_col: string, id: string) => {
                undoDeletes.push(id);
                return { error: null };
              },
            }),
          };
        }
        return {
          delete: () => ({
            in: async () => ({ error: { message: "transient failure" } }),
          }),
        };
      },
    } as unknown as Supabase;

    await expect(replayUndo(supabase, ENTRY_ID)).resolves.toBe(false);
    expect(undoDeletes).toEqual([]);
  });
});
