import { beforeEach, expect, test, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  rateLimit: vi.fn(),
  createClient: vi.fn(),
  fetchCatalogueCover: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getSessionUser: mocks.getSessionUser }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/features/rate-limit/server/rate-limit", () => ({
  RATE_LIMITS: {},
  rateLimit: mocks.rateLimit,
}));
vi.mock("@/features/covers/server/fetch-cover", () => ({
  fetchCatalogueCover: mocks.fetchCatalogueCover,
}));

const { GET } = await import("./route");

const MINE = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a01";
const THEIRS = "7d8f6c0e-52a5-4a43-9f0b-0c8f2f1f6a02";
const COVER = "https://books.google.com/books/content?id=a";

const get = (editionId: string) =>
  GET(new Request("http://localhost/api/covers/x"), {
    params: Promise.resolve({ editionId }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSessionUser.mockResolvedValue({ id: "me" });
  mocks.rateLimit.mockResolvedValue({ ok: true });
  // Row level security: another reader's edition is simply not there.
  mocks.createClient.mockResolvedValue(
    fakeSupabase({ editions: [{ id: MINE, cover_url: COVER }] }).client,
  );
  mocks.fetchCatalogueCover.mockResolvedValue({
    bytes: new Uint8Array([1, 2]),
    type: "image/jpeg",
  });
});

test("answers with the reader's own edition's cover, cached privately", async () => {
  const response = await get(MINE);
  expect(response.status).toBe(200);
  expect(mocks.fetchCatalogueCover).toHaveBeenCalledWith(COVER);
  expect(response.headers.get("content-type")).toBe("image/jpeg");
  expect(response.headers.get("cache-control")).toBe("private, max-age=86400");
});

test("fetches nothing for others' editions, bad ids, or signed-out visitors", async () => {
  expect((await get(THEIRS)).status).toBe(404);
  expect((await get("https://example.com")).status).toBe(400);
  mocks.rateLimit.mockResolvedValue({ ok: false, retryAfterSeconds: 5 });
  expect((await get(MINE)).status).toBe(429);
  mocks.getSessionUser.mockResolvedValue(null);
  expect((await get(MINE)).status).toBe(401);
  expect(mocks.fetchCatalogueCover).not.toHaveBeenCalled();
});

test("says not found when the catalogue has no image", async () => {
  mocks.fetchCatalogueCover.mockResolvedValue(null);
  expect((await get(MINE)).status).toBe(404);
});
