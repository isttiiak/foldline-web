import { beforeEach, expect, test, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({
  signedInClient: vi.fn(),
  runRules: vi.fn(),
}));
vi.mock("@/features/automation/server/engine", () => ({
  runRules: mocks.runRules,
}));
vi.mock("@/features/books/server/guard", () => ({
  signedInClient: mocks.signedInClient,
  refreshLibrary: vi.fn(),
}));

const { startRereadAction, updateReadAction } = await import("./actions");

const READ = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a01";
const WORK = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a02";

beforeEach(() => {
  mocks.runRules.mockReset();
  const { client } = fakeSupabase({
    reads: [
      {
        id: READ,
        work_id: WORK,
        state: "finished",
        edition_id: null,
        created_at: "2026-10-01T00:00:00Z",
        started_on: "2026-10-01",
        finished_on: "2026-10-02",
        stopped_on: null,
      },
    ],
    editions: [{ id: "edition", work_id: WORK }],
  });
  mocks.signedInClient.mockResolvedValue({ supabase: client });
});

test("starting a book again sets off its rules", async () => {
  const result = await startRereadAction({ workId: WORK, today: "2026-11-01" });
  expect(result.status).toBe("started");
  expect(mocks.runRules).toHaveBeenCalledWith(expect.anything(), {
    trigger: "read_state_changed",
    workIds: [WORK],
  });
});

test("a change that leaves the state alone sets off nothing", async () => {
  expect(await updateReadAction({ readId: READ, rating: 4 })).toMatchObject({
    status: "saved",
  });
  expect(mocks.runRules).not.toHaveBeenCalled();
});

test("a new state sets off rules for that read", async () => {
  await updateReadAction({ readId: READ, state: "reading" });
  expect(mocks.runRules).toHaveBeenCalledWith(expect.anything(), {
    trigger: "read_state_changed",
    workIds: [WORK],
    readId: READ,
  });
});
