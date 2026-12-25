import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  metadataEnv: () => ({ OPEN_LIBRARY_CONTACT_EMAIL: "reader@example.test" }),
}));

const { fetchCatalogueCover } = await import("./fetch-cover");

const GOOGLE = "https://books.google.com/books/content?id=a&img=1";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

const fetched = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
const image = () => new Response(JPEG);
const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { location } });

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("returns an image from a catalogue, whatever type it claims to be", async () => {
  fetched.mockResolvedValue(image());
  expect(await fetchCatalogueCover(GOOGLE)).toEqual({
    bytes: JPEG,
    type: "image/jpeg",
  });
});

test.each([
  "https://example.com/cover.jpg",
  "http://books.google.com/books/content?id=a",
  "https://books.google.com:8443/cover.jpg",
  "https://books.google.com.example.com/cover.jpg",
  "https://archive.org/cover.jpg",
  "https://127.0.0.1/cover.jpg",
])("never asks %s", async (address) => {
  expect(await fetchCatalogueCover(address)).toBeNull();
  expect(fetched).not.toHaveBeenCalled();
});

test("follows Open Library to archive.org, saying who asks", async () => {
  fetched
    .mockResolvedValueOnce(redirect("https://archive.org/download/a.jpg"))
    .mockResolvedValueOnce(redirect("https://ia800603.us.archive.org/a.jpg"))
    .mockResolvedValueOnce(image());
  const cover = await fetchCatalogueCover(
    "https://covers.openlibrary.org/b/id/1-L.jpg",
  );
  expect(cover?.type).toBe("image/jpeg");
  expect(fetched.mock.calls[0]?.[1].headers).toMatchObject({
    "user-agent": expect.stringMatching(/^Foldline\/.*reader@example\.test/),
  });
  expect(fetched.mock.calls[1]?.[1].headers).toEqual({});
});

test.each(["https://example.com/a.jpg", "http://169.254.169.254/latest"])(
  "refuses a redirect to %s",
  async (location) => {
    fetched.mockResolvedValue(redirect(location));
    expect(await fetchCatalogueCover(GOOGLE)).toBeNull();
    expect(fetched).toHaveBeenCalledTimes(1);
  },
);

test("gives up on endless redirects", async () => {
  fetched.mockImplementation(async () => redirect(GOOGLE));
  expect(await fetchCatalogueCover(GOOGLE)).toBeNull();
  expect(fetched).toHaveBeenCalledTimes(5);
});

test("refuses anything that is not an image, is too large, or fails", async () => {
  fetched.mockResolvedValueOnce(
    new Response("<html></html>", {
      headers: { "content-type": "image/jpeg" },
    }),
  );
  expect(await fetchCatalogueCover(GOOGLE)).toBeNull();

  const large = new Uint8Array(5 * 1024 * 1024 + 1);
  large.set(JPEG);
  fetched.mockResolvedValueOnce(new Response(large));
  expect(await fetchCatalogueCover(GOOGLE)).toBeNull();

  fetched.mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await fetchCatalogueCover(GOOGLE)).toBeNull();

  fetched.mockRejectedValueOnce(new Error("timed out"));
  expect(await fetchCatalogueCover(GOOGLE)).toBeNull();
});
