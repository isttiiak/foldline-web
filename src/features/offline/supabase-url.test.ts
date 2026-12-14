import { describe, expect, test } from "vitest";

import { isSupabaseDataRequest } from "./supabase-url";

describe("isSupabaseDataRequest", () => {
  test("matches *.supabase.co non-storage requests", () => {
    expect(
      isSupabaseDataRequest(
        new URL("https://abc.supabase.co/rest/v1/works"),
        undefined,
      ),
    ).toBe(true);
    expect(
      isSupabaseDataRequest(
        new URL("https://abc.supabase.co/storage/v1/object/sign/covers/a.webp"),
        undefined,
      ),
    ).toBe(false);
  });

  test("matches custom Supabase domain from NEXT_PUBLIC_SUPABASE_URL", () => {
    const custom = "https://db.foldline.example";
    expect(
      isSupabaseDataRequest(
        new URL("https://db.foldline.example/auth/v1/token"),
        custom,
      ),
    ).toBe(true);
    expect(
      isSupabaseDataRequest(
        new URL("https://db.foldline.example/rest/v1/reads"),
        custom,
      ),
    ).toBe(true);
    expect(
      isSupabaseDataRequest(
        new URL(
          "https://db.foldline.example/storage/v1/object/sign/avatars/a.webp",
        ),
        custom,
      ),
    ).toBe(false);
  });

  test("does not match app origin on a different port or unrelated host", () => {
    expect(
      isSupabaseDataRequest(
        new URL("http://127.0.0.1:3000/app"),
        "http://127.0.0.1:54321",
      ),
    ).toBe(false);
    expect(
      isSupabaseDataRequest(
        new URL("https://foldline.bustandeen.com/app"),
        "https://db.foldline.example",
      ),
    ).toBe(false);
  });
});
