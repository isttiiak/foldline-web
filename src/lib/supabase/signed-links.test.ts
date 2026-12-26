import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSessionUser: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => mocks);

type Signed = { path: string; signedUrl: string };
let sign = vi.fn();
let signedLinks: typeof import("./signed-links").signedLinks;
let made = 0;

const ask = async (user: string | null, paths: string[], bucket = "covers") => {
  mocks.getSessionUser.mockResolvedValue(user && { id: user, email: null });
  const supabase = { storage: { from: () => ({ createSignedUrls: sign }) } };
  return signedLinks(supabase as never, bucket, paths);
};

beforeEach(async () => {
  vi.useRealTimers();
  vi.resetModules();
  made = 0;
  sign = vi.fn(async (paths: string[]) => ({
    data: paths.map((path): Signed => ({
      path,
      signedUrl: `https://x/${path}?${++made}`,
    })),
    error: null,
  }));
  ({ signedLinks } = await import("./signed-links"));
});

test("the same photo keeps its address, and only new ones are asked for", async () => {
  const first = await ask("me", ["a", "b"]);
  const second = await ask("me", ["a", "b", "c"]);
  expect(second.get("a")).toBe(first.get("a"));
  expect(sign).toHaveBeenCalledTimes(2);
  expect(sign.mock.calls[1]?.[0]).toEqual(["c"]);
});

test("a link is never given to another reader, or for another bucket", async () => {
  const mine = await ask("me", ["shared-path"]);
  const theirs = await ask("them", ["shared-path"]);
  const avatar = await ask("me", ["shared-path"], "avatars");
  expect(sign).toHaveBeenCalledTimes(3);
  expect(theirs.get("shared-path")).not.toBe(mine.get("shared-path"));
  expect(avatar.get("shared-path")).not.toBe(mine.get("shared-path"));

  // Storage refuses a path that is not theirs: they get nothing, not my link.
  sign.mockResolvedValueOnce({
    data: [{ path: null, signedUrl: "", error: "not found" }],
    error: null,
  });
  expect((await ask("stranger", ["shared-path"])).size).toBe(0);
  expect((await ask(null, ["shared-path"])).size).toBe(0);
});

test("a link is renewed well before it expires", async () => {
  vi.useFakeTimers({ now: 0 });
  const first = await ask("me", ["a"]);
  vi.setSystemTime(59 * 60 * 1000);
  expect((await ask("me", ["a"])).get("a")).toBe(first.get("a"));
  vi.setSystemTime(61 * 60 * 1000);
  expect((await ask("me", ["a"])).get("a")).not.toBe(first.get("a"));
});

test("a failure still gives the links that are known", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await ask("me", ["a"]);
  sign.mockResolvedValueOnce({ data: null, error: { message: "down" } });
  expect([...(await ask("me", ["a", "b"])).keys()]).toEqual(["a"]);
});
