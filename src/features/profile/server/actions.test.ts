import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  rateLimit: vi.fn(),
  createClient: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
  storageUpload: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ getSessionUser: mocks.getSessionUser }));
vi.mock("@/features/rate-limit/server/rate-limit", () => ({
  RATE_LIMITS: {
    profileUpdate: {
      name: "profile-update",
      kind: "user",
      limit: 30,
      windowSeconds: 3600,
    },
  },
  rateLimit: mocks.rateLimit,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

const { uploadAvatarAction } = await import("./actions");

describe("uploadAvatarAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionUser.mockResolvedValue({ id: "user-1" });
    mocks.rateLimit.mockResolvedValue({ ok: true });
    mocks.createClient.mockResolvedValue({
      storage: {
        from: () => ({ upload: mocks.storageUpload }),
      },
    });
  });

  test("rejects spoofed image uploads before calling Storage", async () => {
    const formData = new FormData();
    formData.set(
      "avatar",
      new File(["<svg onload=alert(1)>"], "avatar.webp", {
        type: "image/webp",
      }),
    );

    const result = await uploadAvatarAction({ status: "idle" }, formData);

    expect(result).toEqual({ status: "error", reason: "type" });
    expect(mocks.storageUpload).not.toHaveBeenCalled();
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});
