import { expect, test, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => mocks);

const { getRhythm } = await import("./queries");

test("reads past the first 1,000 still reach the calendar", async () => {
  const none = { started_on: null, finished_on: null, stopped_on: null };
  const reads = Array.from({ length: 1500 }, () => ({
    ...none,
    finished_on: "2026-03-01",
  }));
  // Only the very last row is on another day.
  reads.push({ ...none, finished_on: "2026-04-02" });
  const { client } = fakeSupabase({ reads, progress_events: [] });
  mocks.createClient.mockResolvedValue(client);

  const result = JSON.stringify(
    await getRhythm(2026, "Asia/Dhaka", "2026-12-01"),
  );
  expect(result).toContain('"date":"2026-03-01","count":1500');
  expect(result).toContain('"date":"2026-04-02","count":1,');
});
