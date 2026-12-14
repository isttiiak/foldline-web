import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  guardMetadataRequest: vi.fn(),
  lookupIsbn: vi.fn(),
}));

vi.mock("@/features/metadata/server/respond", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/metadata/server/respond")>();
  return {
    ...actual,
    guardMetadataRequest: mocks.guardMetadataRequest,
  };
});

vi.mock("@/features/metadata/server/lookup", () => ({
  lookupIsbn: mocks.lookupIsbn,
}));

vi.mock("server-only", () => ({}));

const { GET } = await import("./route");

describe("GET /api/metadata/isbn/[isbn]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guardMetadataRequest.mockResolvedValue(null);
  });

  test("returns 400 invalid_input on malformed percent-encoding", async () => {
    const response = await GET(
      new Request("http://localhost/api/metadata/isbn/%E0%A4%A"),
      {
        params: Promise.resolve({ isbn: "%E0%A4%A" }),
      },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: "invalid_input",
    });
    expect(mocks.lookupIsbn).not.toHaveBeenCalled();
  });
});
