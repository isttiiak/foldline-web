import { describe, expect, it } from "vitest";

import {
  applyLibraryView,
  countByState,
  libraryHref,
  likePattern,
  parseLibraryParams,
  type LibraryRow,
} from "./query";

function row(overrides: Partial<LibraryRow> & { id: string }): LibraryRow {
  return {
    title: overrides.id,
    authors: [],
    coverPath: null,
    coverUrl: null,
    coverDesign: null,
    state: "planned",
    fraction: null,
    rating: null,
    finishedOn: null,
    createdAt: "2026-01-01T00:00:00Z",
    formats: ["paperback"],
    tagIds: [],
    shelfIds: [],
    statusId: null,
    seriesName: null,
    seriesPosition: null,
    ...overrides,
  };
}

const ids = (rows: LibraryRow[]) => rows.map((r) => r.id);
const view = (
  rows: LibraryRow[],
  params: Partial<Parameters<typeof applyLibraryView>[1]> = {},
) => applyLibraryView(rows, { sort: "added", ...params });

describe("parseLibraryParams", () => {
  it("uses defaults for an empty query", () => {
    expect(parseLibraryParams({})).toEqual({
      q: "",
      state: undefined,
      format: undefined,
      sort: "added",
      pages: 1,
    });
  });

  it("reads valid values and the first of repeated ones", () => {
    expect(
      parseLibraryParams({
        q: ["  dune ", "x"],
        state: "reading",
        format: "ebook",
        sort: "rating",
        pages: "3",
      }),
    ).toEqual({
      q: "dune",
      state: "reading",
      format: "ebook",
      sort: "rating",
      pages: 3,
    });
  });

  it("falls back on anything invalid", () => {
    expect(
      parseLibraryParams({
        q: "x".repeat(500),
        state: "bogus",
        format: "vinyl",
        sort: "random",
        pages: "-4",
      }),
    ).toEqual({
      q: "",
      state: undefined,
      format: undefined,
      sort: "added",
      pages: 1,
    });
    expect(parseLibraryParams({ pages: "9999" }).pages).toBe(1);
  });
});

describe("applyLibraryView", () => {
  const rows = [
    row({ id: "a", createdAt: "2026-01-01T00:00:00Z", title: "Zebra" }),
    row({ id: "b", createdAt: "2026-03-01T00:00:00Z", title: "apple" }),
    row({ id: "c", createdAt: "2026-02-01T00:00:00Z", title: "Mango" }),
  ];

  it("sorts by recently added by default", () => {
    expect(ids(view(rows).books)).toEqual(["b", "c", "a"]);
  });

  it("sorts titles ignoring case", () => {
    expect(ids(view(rows, { sort: "title" }).books)).toEqual(["b", "c", "a"]);
  });

  it("sorts by author and puts uncredited books last", () => {
    const withAuthors = [
      row({ id: "none" }),
      row({ id: "w", authors: ["Woolf"] }),
      row({ id: "a", authors: ["Austen"] }),
    ];
    expect(ids(view(withAuthors, { sort: "author" }).books)).toEqual([
      "a",
      "w",
      "none",
    ]);
  });

  it("sorts by latest finish date with unfinished books last", () => {
    const finished = [
      row({ id: "x" }),
      row({ id: "old", finishedOn: "2025-02-01" }),
      row({ id: "new", finishedOn: "2026-02-01" }),
    ];
    expect(ids(view(finished, { sort: "finished" }).books)).toEqual([
      "new",
      "old",
      "x",
    ]);
  });

  it("sorts by rating with unrated books last, ties by newest added", () => {
    const rated = [
      row({ id: "u", createdAt: "2026-05-01T00:00:00Z" }),
      row({ id: "five", rating: 10, createdAt: "2026-01-01T00:00:00Z" }),
      row({ id: "five-new", rating: 10, createdAt: "2026-02-01T00:00:00Z" }),
      row({ id: "three", rating: 6 }),
    ];
    expect(ids(view(rated, { sort: "rating" }).books)).toEqual([
      "five-new",
      "five",
      "three",
      "u",
    ]);
  });

  it("filters by state and keeps counts for the other states", () => {
    const mixed = [
      row({ id: "r", state: "reading" }),
      row({ id: "f1", state: "finished" }),
      row({ id: "f2", state: "finished" }),
      row({ id: "n", state: null }),
    ];
    const result = view(mixed, { state: "finished" });
    expect(ids(result.books).sort()).toEqual(["f1", "f2"]);
    expect(result.counts).toMatchObject({
      all: 4,
      reading: 1,
      finished: 2,
      planned: 0,
    });
  });

  it("filters by any edition format and counts within it", () => {
    const formats = [
      row({ id: "p", formats: ["paperback"] }),
      row({
        id: "both",
        formats: ["paperback", "audiobook"],
        state: "reading",
      }),
      row({ id: "a", formats: ["audiobook"], state: "reading" }),
    ];
    const result = view(formats, { format: "audiobook" });
    expect(ids(result.books).sort()).toEqual(["a", "both"]);
    expect(result.counts.all).toBe(2);
    expect(result.counts.reading).toBe(2);
  });

  it("filters by tag, manual shelf and custom status", () => {
    const tag = "11111111-1111-4111-8111-111111111111";
    const shelf = "22222222-2222-4222-8222-222222222222";
    const status = "33333333-3333-4333-8333-333333333333";
    const tagged = [
      row({ id: "t", tagIds: [tag] }),
      row({ id: "s", shelfIds: [shelf], tagIds: [tag] }),
      row({ id: "u", statusId: status, state: "reading" }),
      row({ id: "none" }),
    ];
    expect(ids(view(tagged, { tag }).books).sort()).toEqual(["s", "t"]);
    expect(ids(view(tagged, { tag, shelf }).books)).toEqual(["s"]);
    const byStatus = view(tagged, { status });
    expect(ids(byStatus.books)).toEqual(["u"]);
    expect(byStatus.counts.reading).toBe(1);
  });

  it("filters by series case-insensitively and sorts by seriesPosition (nulls last)", () => {
    const books = [
      row({
        id: "extra",
        title: "Tales from Earthsea",
        seriesName: "Earthsea",
        seriesPosition: null,
        state: "planned",
      }),
      row({
        id: "book-3",
        title: "The Farthest Shore",
        seriesName: "earthsea",
        seriesPosition: 3,
        state: "reading",
      }),
      row({
        id: "book-1",
        title: "A Wizard of Earthsea",
        seriesName: "Earthsea",
        seriesPosition: 1,
        state: "finished",
      }),
      row({
        id: "book-2",
        title: "The Tombs of Atuan",
        seriesName: "Earthsea",
        seriesPosition: 2,
        state: "finished",
      }),
      row({
        id: "other",
        title: "Piranesi",
        seriesName: "Other",
        seriesPosition: 1,
        state: "finished",
      }),
    ];
    const result = view(books, { series: "Earthsea" });
    expect(ids(result.books)).toEqual(["book-1", "book-2", "book-3", "extra"]);
    expect(result.counts).toMatchObject({
      all: 4,
      finished: 2,
      reading: 1,
      planned: 1,
    });

    // Explicit sort still works when filtering a series.
    expect(
      ids(view(books, { series: "Earthsea", sort: "title" }).books),
    ).toEqual(["book-1", "extra", "book-3", "book-2"]);
  });

  it("does not change the rows it is given", () => {
    const copy = [...rows];
    view(rows, { sort: "title" });
    expect(rows).toEqual(copy);
  });
});

describe("countByState", () => {
  it("counts every state, including none", () => {
    expect(countByState([])).toEqual({
      all: 0,
      planned: 0,
      reading: 0,
      resting: 0,
      finished: 0,
      dnf: 0,
    });
  });
});

describe("likePattern", () => {
  it("escapes wildcard characters", () => {
    expect(likePattern("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
  });
});

describe("parseLibraryParams (organising)", () => {
  it("parses series and ignores blank or overlong values", () => {
    expect(parseLibraryParams({ series: " Earthsea " }).series).toBe(
      "Earthsea",
    );
    expect(parseLibraryParams({ series: "   " }).series).toBeUndefined();
    expect(
      parseLibraryParams({ series: "x".repeat(501) }).series,
    ).toBeUndefined();
  });

  it("keeps valid ids and drops anything else", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(
      parseLibraryParams({ tag: id, shelf: "nope", status: [id, "x"] }),
    ).toMatchObject({ tag: id, shelf: undefined, status: id });
  });
});

describe("libraryHref", () => {
  it("leaves defaults out", () => {
    expect(libraryHref({ sort: "added", pages: 1, q: "" })).toBe("/app");
  });

  it("encodes the chosen view", () => {
    expect(
      libraryHref({ q: "পথের", state: "reading", sort: "title", pages: 2 }),
    ).toBe(
      "/app?q=%E0%A6%AA%E0%A6%A5%E0%A7%87%E0%A6%B0&state=reading&sort=title&pages=2",
    );
    expect(libraryHref({ series: "Earthsea" })).toBe("/app?series=Earthsea");
  });
});
