import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  rateLimit: vi.fn(),
  rateLimitByIp: vi.fn(),
  getGoogleSignInUrl: vi.fn(),
  sendMagicLink: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/features/rate-limit/server/rate-limit", () => ({
  RATE_LIMITS: {
    magicLinkIp: {
      name: "magic-link",
      kind: "ip",
      limit: 5,
      windowSeconds: 3600,
    },
    magicLinkEmail: {
      name: "magic-link",
      kind: "email",
      limit: 3,
      windowSeconds: 3600,
    },
    googleSignIn: {
      name: "google-sign-in",
      kind: "ip",
      limit: 20,
      windowSeconds: 3600,
    },
  },
  rateLimit: mocks.rateLimit,
  rateLimitByIp: mocks.rateLimitByIp,
}));
vi.mock("@/lib/auth", () => ({
  getGoogleSignInUrl: mocks.getGoogleSignInUrl,
  sendMagicLink: mocks.sendMagicLink,
  signOut: mocks.signOut,
}));

const { requestMagicLink, signInWithGoogle } = await import("./actions");

describe("auth server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rateLimit.mockResolvedValue({ ok: true });
    mocks.rateLimitByIp.mockResolvedValue({ ok: true });
    mocks.getGoogleSignInUrl.mockResolvedValue({
      ok: true,
      url: "https://accounts.google.com/o/oauth2/auth",
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("requestMagicLink rejects invocations while magic link auth is disabled", async () => {
    const formData = new FormData();
    formData.set("email", "reader@example.com");

    const result = await requestMagicLink({ status: "idle" }, formData);

    expect(result).toEqual({ status: "error", reason: "generic" });
    expect(mocks.sendMagicLink).not.toHaveBeenCalled();
    expect(mocks.rateLimit).not.toHaveBeenCalled();
    expect(mocks.rateLimitByIp).not.toHaveBeenCalled();
  });

  test("signInWithGoogle uses NEXT_PUBLIC_SITE_URL in production and ignores spoofed headers", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foldline.bustandeen.com");
    mocks.headers.mockResolvedValue(
      new Headers({
        origin: "https://evil.example",
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "https",
      }),
    );

    const formData = new FormData();
    formData.set("next", "/app/shelves");

    await expect(signInWithGoogle(formData)).rejects.toThrow(
      "REDIRECT:https://accounts.google.com/o/oauth2/auth",
    );
    expect(mocks.getGoogleSignInUrl).toHaveBeenCalledWith(
      "https://foldline.bustandeen.com/auth/callback?next=%2Fapp%2Fshelves",
    );
  });

  test("signInWithGoogle falls back to request headers outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://foldline.bustandeen.com");
    mocks.headers.mockResolvedValue(
      new Headers({
        origin: "http://localhost:3000",
      }),
    );

    const formData = new FormData();
    formData.set("next", "/app");

    await expect(signInWithGoogle(formData)).rejects.toThrow(
      "REDIRECT:https://accounts.google.com/o/oauth2/auth",
    );
    expect(mocks.getGoogleSignInUrl).toHaveBeenCalledWith(
      "http://localhost:3000/auth/callback?next=%2Fapp",
    );
  });
});
