import { beforeEach, expect, test, vi } from "vitest";

import type { Supabase } from "@/features/books/server/guard";
import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({ runRules: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/features/automation/server/engine", () => mocks);

const { logProgressEntry } = await import("./log");

const READ = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a01";

function log(state: string) {
  const { client } = fakeSupabase({
    reads: [
      { id: READ, work_id: "work", state, started_on: null, editions: null },
    ],
  });
  return logProgressEntry(client as unknown as Supabase, {
    readId: READ,
    unit: "percent",
    value: 10,
    today: "2026-10-01",
  });
}

beforeEach(() => {
  mocks.runRules.mockReset();
});

test.each(["planned", "resting"])(
  "progress that starts a %s book sets off its rules",
  async (state) => {
    expect(await log(state)).toMatchObject({ status: "logged" });
    expect(mocks.runRules).toHaveBeenCalledWith(expect.anything(), {
      trigger: "read_state_changed",
      workIds: ["work"],
      readId: READ,
    });
  },
);

test("progress on a book already being read does not", async () => {
  expect(await log("reading")).toMatchObject({ status: "logged" });
  expect(mocks.runRules).not.toHaveBeenCalled();
});
