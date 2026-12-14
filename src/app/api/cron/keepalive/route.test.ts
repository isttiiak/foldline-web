import { afterEach, describe, expect, test, vi } from "vitest";

const limitMock = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        limit: limitMock,
      }),
    }),
  }),
}));

import { GET } from "./route";

const SECRET = "test-cron-secret-value-1234";

describe("GET /api/cron/keepalive", () => {
  const original = process.env.CRON_SECRET;

  afterEach(() => {
    limitMock.mockReset();
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  test("returns 503 when CRON_SECRET is missing or too short", async () => {
    delete process.env.CRON_SECRET;
    const missing = await GET(
      new Request("https://foldline.test/api/cron/keepalive"),
    );
    expect(missing.status).toBe(503);
    expect(missing.headers.get("cache-control")).toBe("no-store");

    process.env.CRON_SECRET = "too-short";
    const short = await GET(
      new Request("https://foldline.test/api/cron/keepalive", {
        headers: { authorization: "Bearer too-short" },
      }),
    );
    expect(short.status).toBe(503);
    expect(limitMock).not.toHaveBeenCalled();
  });

  test("returns 401 without a matching Bearer token", async () => {
    process.env.CRON_SECRET = SECRET;
    const noHeader = await GET(
      new Request("https://foldline.test/api/cron/keepalive"),
    );
    expect(noHeader.status).toBe(401);

    const wrong = await GET(
      new Request("https://foldline.test/api/cron/keepalive", {
        headers: { authorization: "Bearer wrong-secret-value-1234" },
      }),
    );
    expect(wrong.status).toBe(401);
    expect(limitMock).not.toHaveBeenCalled();
  });

  test("returns 200 when authorised and Supabase responds", async () => {
    process.env.CRON_SECRET = SECRET;
    limitMock.mockResolvedValueOnce({ data: [], error: null });
    const res = await GET(
      new Request("https://foldline.test/api/cron/keepalive", {
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true });
    expect(limitMock).toHaveBeenCalledWith(1);
  });

  test("returns 500 when the Supabase ping fails", async () => {
    process.env.CRON_SECRET = SECRET;
    limitMock.mockResolvedValueOnce({
      data: null,
      error: { message: "connection refused" },
    });
    const res = await GET(
      new Request("https://foldline.test/api/cron/keepalive", {
        headers: { authorization: `Bearer ${SECRET}` },
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: "database_error" });
  });
});
