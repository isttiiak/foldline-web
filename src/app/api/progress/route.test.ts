import { expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  logProgressEntry: vi.fn(async () => ({ status: "logged" })),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/features/books/server/guard", () => ({ refreshLibrary: vi.fn() }));
vi.mock("@/features/progress/server/log", () => mocks);
vi.mock("@/features/rate-limit/server/rate-limit", () => ({
  RATE_LIMITS: { bookEdit: {} },
  rateLimit: async () => ({ ok: true }),
}));
vi.mock("@/lib/auth", () => ({ getSessionUser: async () => ({ id: "me" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));

const { POST } = await import("./route");

test("another reader's entry is kept, never stored or refused", async () => {
  const entries = [{ userId: "someone" }, { userId: "me" }, {}];
  const response = await POST(
    new Request("http://localhost/api/progress", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ entries }),
    }),
  );
  expect(await response.json()).toEqual({
    ok: true,
    outcomes: ["kept", "logged", "logged"],
  });
  expect(mocks.logProgressEntry).toHaveBeenCalledTimes(2);
});
