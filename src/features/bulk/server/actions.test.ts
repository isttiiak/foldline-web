import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({
  signedInClient: vi.fn(),
  getProfile: vi.fn(),
  runRules: vi.fn(),
  recordUndo: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/features/books/server/guard", () => ({
  signedInClient: mocks.signedInClient,
  refreshLibrary: vi.fn(),
}));
vi.mock("@/features/books/server/delete", () => ({ deleteWorks: vi.fn() }));
vi.mock("@/features/profile/server/queries", () => ({
  getProfile: mocks.getProfile,
}));
vi.mock("@/features/undo/server/undo", () => ({
  recordUndo: mocks.recordUndo,
}));
vi.mock("@/features/automation/server/engine", () => ({
  runRules: mocks.runRules,
}));

const { bulkSetStateAction, bulkTagAction } = await import("./actions");

const WORK = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a01";

const SHELF = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a02";
const TAG = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a03";
const RULE_TAG = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a04";
const TAGGED = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a05";
const byRules = {
  addedTags: [{ work_id: WORK, tag_id: RULE_TAG }],
  addedShelfItems: [{ work_id: WORK, shelf_id: SHELF }],
  removedShelfItems: [],
};

function shelfWith(started_on: string) {
  const fake = fakeSupabase({
    reads: [
      {
        id: "read",
        work_id: WORK,
        state: "reading",
        started_on,
        finished_on: null,
        stopped_on: null,
        custom_status_id: null,
        created_at: "2026-10-01T00:00:00Z",
      },
    ],
  });
  mocks.signedInClient.mockResolvedValue({ supabase: fake.client });
  return fake;
}

beforeEach(() => {
  // 1 am on 2 October in Dhaka, still 1 October in UTC.
  vi.useFakeTimers({ now: new Date("2026-10-01T19:00:00Z"), toFake: ["Date"] });
  mocks.getProfile.mockResolvedValue({ timezone: "Asia/Dhaka" });
  mocks.recordUndo.mockReset().mockResolvedValue(null);
  mocks.runRules.mockReset().mockResolvedValue(byRules);
});
afterEach(() => vi.useRealTimers());

test("finishing in bulk uses the reader's own day", async () => {
  const { writes } = shelfWith("2026-10-02");
  const result = await bulkSetStateAction({
    workIds: [WORK],
    state: "finished",
  });
  expect(result).toMatchObject({ status: "saved", changed: 1 });
  expect(writes[0]?.values).toMatchObject({
    started_on: "2026-10-02",
    finished_on: "2026-10-02",
  });
});

test("without a profile it still never finishes before the start", async () => {
  mocks.getProfile.mockResolvedValue(null);
  const { writes } = shelfWith("2026-10-02");
  await bulkSetStateAction({ workIds: [WORK], state: "finished" });
  expect(writes[0]?.values).toMatchObject({ finished_on: "2026-10-02" });
});

test("a bulk state change sets off rules, and one undo covers both", async () => {
  shelfWith("2026-10-01");
  await bulkSetStateAction({ workIds: [WORK], state: "finished" });
  expect(mocks.runRules).toHaveBeenCalledWith(expect.anything(), {
    trigger: "read_state_changed",
    workIds: [WORK],
  });
  expect(mocks.recordUndo.mock.calls[0]?.[3]).toMatchObject({
    reads: [{ id: "read", state: "reading" }],
    ...byRules,
  });
});

test("books already in that state set nothing off", async () => {
  shelfWith("2026-10-01");
  await bulkSetStateAction({ workIds: [WORK], state: "reading" });
  expect(mocks.runRules).toHaveBeenCalledWith(expect.anything(), {
    trigger: "read_state_changed",
    workIds: [],
  });
});

test("tagging in bulk sets off rules for newly tagged books only", async () => {
  const { client } = fakeSupabase({
    work_tags: [{ work_id: TAGGED, tag_id: TAG }],
  });
  mocks.signedInClient.mockResolvedValue({ supabase: client });
  await bulkTagAction({ workIds: [WORK, TAGGED], mode: "add", tagId: TAG });
  expect(mocks.runRules).toHaveBeenCalledWith(expect.anything(), {
    trigger: "book_tagged",
    workIds: [WORK],
  });
  expect(mocks.recordUndo.mock.calls[0]?.[3]).toMatchObject({
    addedTags: [{ work_id: WORK, tag_id: TAG }, ...byRules.addedTags],
    addedShelfItems: byRules.addedShelfItems,
  });
});
