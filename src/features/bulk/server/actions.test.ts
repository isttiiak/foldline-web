import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({
  signedInClient: vi.fn(),
  getProfile: vi.fn(),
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
  recordUndo: async () => null,
}));

const { bulkSetStateAction } = await import("./actions");

const WORK = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a01";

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
