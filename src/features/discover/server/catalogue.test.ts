import { describe, expect, test, vi } from "vitest";

import type { Json } from "@/lib/supabase/database.types";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/features/rate-limit/server/rate-limit", async () => ({
  RATE_LIMITS: (await import("@/features/rate-limit/policies")).RATE_LIMITS,
  rateLimitGlobal: vi.fn(),
}));

const { authorDetails, bookDetails, discoverRow, moreByAuthor } =
  await import("./catalogue");
type CatalogueDeps = import("./catalogue").CatalogueDeps;

const TODAY = "2026-12-27";
const HOUR = 60 * 60 * 1000;

type Answer = { status: number } | object;

/** The catalogue as a function from URL to answer, with a cache in memory. */
function setup(answer: (url: URL) => Answer) {
  const rows = new Map<string, Json>();
  const later: (() => Promise<void>)[] = [];
  const urls: URL[] = [];
  const deps = {
    store: {
      get: async (_provider: string, key: string) => rows.get(key) ?? null,
      set: async (_provider: string, key: string, payload: Json) => {
        rows.set(key, payload);
      },
    },
    fetchJson: async (
      address: string,
      schema: { parse: (value: unknown) => unknown },
    ) => {
      const url = new URL(address);
      urls.push(url);
      const body = answer(url);
      if ("status" in body) {
        return {
          ok: false,
          reason: body.status === 404 ? "not_found" : "error",
        };
      }
      return { ok: true, data: schema.parse(body) };
    },
    withinBudget: vi.fn(async () => true),
    openLibraryContact: "owner@example.test",
    googleBooksKey: null,
    later: (task: () => Promise<void>) => void later.push(task),
    pause: vi.fn(async () => {}),
  };
  return {
    deps: deps as unknown as CatalogueDeps,
    later,
    urls,
    rows,
    raw: deps,
  };
}

const doc = (
  n: number,
  title: string,
  date: string,
  author = `Author ${n}`,
) => ({
  key: `/works/OL${n}W`,
  title,
  author_name: [author],
  author_key: [`OL${n}A`],
  first_publish_year: 2026,
  cover_i: n,
  editions: {
    docs: [
      { key: `/books/OL${n}M`, title, publish_date: [date], language: ["eng"] },
    ],
  },
});

const titles = async (promise: ReturnType<typeof discoverRow>) => {
  const result = await promise;
  return result.ok ? result.value.books.map((book) => book.title) : result;
};

describe("a row", () => {
  test("keeps books that are not out yet for coming soon, soonest first", async () => {
    const docs = [
      doc(1, "Later", "May 11, 2027"),
      doc(2, "Some day", "2027"),
      doc(3, "Out", "2026-01-20"),
      doc(4, "Sooner", "01/12/2027"),
    ];
    const { deps } = setup(() => ({ docs }));
    expect(await titles(discoverRow("new", null, 1, TODAY, deps))).toEqual([
      "Out",
    ]);
    expect(await titles(discoverRow("soon", null, 1, TODAY, deps))).toEqual([
      "Sooner",
      "Later",
      "Some day",
    ]);
  });

  test("lets no author fill the start of it", async () => {
    const { deps } = setup(() => ({
      docs: [
        ...[1, 2, 3].map((n) =>
          doc(n, `Same ${n}`, "2026-01-01", "One Author"),
        ),
        doc(4, "Another", "2026-01-01"),
      ],
    }));
    expect(await titles(discoverRow("new", null, 1, TODAY, deps))).toEqual([
      "Same 1",
      "Same 2",
      "Another",
      "Same 3",
    ]);
  });

  test("shows the kept answer at once and asks again afterwards when it is old", async () => {
    let title = "First";
    const { deps, later, urls } = setup(() => ({
      docs: [doc(1, title, "2026-01-01")],
    }));
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      await discoverRow("new", null, 1, TODAY, deps);
      await discoverRow("new", null, 1, TODAY, deps);
      expect(urls).toHaveLength(1);
      expect(later).toHaveLength(0);

      title = "Second";
      clock.mockReturnValue(now + 25 * HOUR);
      expect(await titles(discoverRow("new", null, 1, TODAY, deps))).toEqual([
        "First",
      ]);
      expect(later).toHaveLength(1);
      await later[0]!();
      expect(await titles(discoverRow("new", null, 1, TODAY, deps))).toEqual([
        "Second",
      ]);
    } finally {
      clock.mockRestore();
    }
  });

  test("an old answer outlives a catalogue that is down", async () => {
    let down = false;
    const { deps, later } = setup(() =>
      down ? { status: 503 } : { docs: [doc(1, "Kept", "2026-01-01")] },
    );
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      await discoverRow("new", null, 1, TODAY, deps);
      down = true;
      clock.mockReturnValue(now + 25 * HOUR);
      await discoverRow("new", null, 1, TODAY, deps);
      await later[0]!();
      expect(await titles(discoverRow("new", null, 1, TODAY, deps))).toEqual([
        "Kept",
      ]);
    } finally {
      clock.mockRestore();
    }
  });

  test("waits for its turn, and says so when the catalogue does not answer", async () => {
    const waiting = setup(() => ({ docs: [doc(1, "Here", "2026-01-01")] }));
    waiting.raw.withinBudget
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    expect(
      await titles(discoverRow("new", null, 1, TODAY, waiting.deps)),
    ).toEqual(["Here"]);
    expect(waiting.raw.pause).toHaveBeenCalledTimes(2);

    const { deps } = setup(() => ({ status: 503 }));
    expect(await discoverRow("new", null, 1, TODAY, deps)).toEqual({
      ok: false,
      reason: "busy",
    });
  });

  test("offers another page only while pages come back full", async () => {
    const full = Array.from({ length: 40 }, (_, i) =>
      doc(i + 1, `Book ${i}`, "2026-01-01"),
    );
    const { deps, urls } = setup((url) => ({
      docs: url.searchParams.get("page") === "2" ? full.slice(0, 3) : full,
    }));
    expect(await discoverRow("new", null, 1, TODAY, deps)).toMatchObject({
      value: { next: 2 },
    });
    expect(await discoverRow("new", null, 2, TODAY, deps)).toMatchObject({
      value: { next: null },
    });
    expect(urls[1]!.searchParams.get("page")).toBe("2");
  });
});

describe("a book's details", () => {
  const work = {
    description: {
      value:
        "A **fine** book. ([Source][1])\r\n\r\n[1]: https://example.test\r\n----------\r\nAlso contained in: Others",
    },
    subjects: ["Foxes", "foxes", "nyt:list=2015", "Open Library Staff Picks"],
  };

  test("come from the edition asked for and the work's own record", async () => {
    const { deps, urls } = setup((url) =>
      url.pathname === "/search.json"
        ? { docs: [doc(7, "Mr Fox", "1991")] }
        : work,
    );
    expect(await bookDetails("OL7W", "OL7M", deps)).toMatchObject({
      ok: true,
      value: {
        workId: "OL7W",
        book: { title: "Mr Fox", description: "A fine book." },
        subjects: ["Foxes"],
        authorIds: ["OL7A"],
      },
    });
    expect(urls.map((url) => url.searchParams.get("q"))).toContain(
      "edition_key:OL7M",
    );
  });

  test("still show when only the description is missing", async () => {
    const { deps } = setup((url) =>
      url.pathname === "/search.json"
        ? { docs: [doc(7, "Mr Fox", "1991")] }
        : { status: 503 },
    );
    expect(await bookDetails("OL7W", null, deps)).toMatchObject({
      ok: true,
      value: { book: { description: null }, subjects: [] },
    });
  });

  test("follow a work that was merged into another", async () => {
    const { deps } = setup((url) => {
      if (url.pathname === "/works/OL1W.json") {
        return { type: { key: "/type/redirect" }, location: "/works/OL7W" };
      }
      if (url.pathname === "/works/OL7W.json") return work;
      return url.searchParams.get("q")?.includes("OL7W")
        ? { docs: [doc(7, "Mr Fox", "1991")] }
        : { docs: [] };
    });
    expect(await bookDetails("OL1W", null, deps)).toMatchObject({
      ok: true,
      value: { workId: "OL7W", book: { description: "A fine book." } },
    });
  });

  test("an edition of another book is not found", async () => {
    const { deps } = setup((url) =>
      url.pathname === "/search.json"
        ? { docs: [doc(7, "Mr Fox", "1991")] }
        : work,
    );
    expect(await bookDetails("OL1W", "OL7M", deps)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("an author", () => {
  test("links only to Wikipedia itself, over https", async () => {
    const { deps } = setup(() => ({
      name: "Roald Dahl",
      bio: "Wrote.",
      photos: [-1, 12],
      links: [
        { url: "https://wikipedia.org.example.test/x" },
        { url: "not a link" },
        { url: "http://en.wikipedia.org/wiki/Roald_Dahl" },
      ],
    }));
    expect(await authorDetails("OL7A", deps)).toMatchObject({
      name: "Roald Dahl",
      photoUrl: "https://covers.openlibrary.org/a/id/12-M.jpg",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Roald_Dahl",
    });
  });

  test("other books leave out the one being looked at", async () => {
    const { deps } = setup(() => ({
      docs: [doc(1, "This", "2001"), doc(2, "Other", "2002")],
    }));
    const books = await moreByAuthor("OL7A", "en", "OL1W", deps);
    expect(books.map((book) => book.title)).toEqual(["Other"]);
  });

  test("an author the catalogue cannot give is simply left out", async () => {
    const { deps } = setup(() => ({ status: 503 }));
    expect(await authorDetails("OL7A", deps)).toBeNull();
    expect(await moreByAuthor("OL7A", null, "OL1W", deps)).toEqual([]);
  });
});
