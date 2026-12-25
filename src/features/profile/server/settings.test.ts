import { expect, test, vi } from "vitest";

import type { Supabase } from "@/features/books/server/guard";
import { fakeSupabase } from "@/test/fake-supabase";

vi.mock("server-only", () => ({}));

const { saveSettings } = await import("./settings");

test("changing one setting keeps the others and can set columns too", async () => {
  const { client, writes } = fakeSupabase({
    profiles: [{ settings: { hide_stats: true, rating_scale: "ten" } }],
  });
  const problem = await saveSettings(
    client as unknown as Supabase,
    "me",
    { timezone_asked: true },
    { timezone: "Asia/Dhaka" },
  );
  expect(problem).toBeNull();
  expect(writes[0]?.values).toEqual({
    timezone: "Asia/Dhaka",
    settings: { hide_stats: true, rating_scale: "ten", timezone_asked: true },
  });
});

test("nothing is written when the profile cannot be read", async () => {
  const { client, writes } = fakeSupabase({ profiles: { error: "down" } });
  expect(
    await saveSettings(client as unknown as Supabase, "me", { a: 1 }),
  ).toBe("down");
  expect(writes).toEqual([]);
});
