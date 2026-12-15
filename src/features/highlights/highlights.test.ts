import { describe, expect, it } from "vitest";

import { highlightCreateSchema, highlightInputSchema } from "./schemas";
import { filterHighlights, type SearchableHighlight } from "./search";

describe("highlight schemas", () => {
  it("accepts a quote with optional note, location and tags", () => {
    const parsed = highlightInputSchema.safeParse({
      kind: "highlight",
      text: "We are all stories in the end.",
      note: "Loved this line.",
      location: "p. 112",
      tags: ["Memory", "memory", "Craft"],
      favourite: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.tags).toEqual(["Memory", "Craft"]);
      expect(parsed.data.favourite).toBe(true);
    }
  });

  it("refuses an entry with neither text nor note", () => {
    const parsed = highlightInputSchema.safeParse({
      kind: "note",
      text: "   ",
      note: "",
    });
    expect(parsed.success).toBe(false);
  });

  it("validates create payload ids", () => {
    const parsed = highlightCreateSchema.safeParse({
      workId: "11111111-1111-4111-8111-111111111111",
      readId: null,
      highlight: {
        kind: "bookmark",
        note: "Stopped before chapter 5",
      },
    });
    expect(parsed.success).toBe(true);
  });
});

describe("filterHighlights", () => {
  const items: (SearchableHighlight & { id: string })[] = [
    {
      id: "1",
      workId: "w1",
      kind: "highlight",
      text: "আদর্শ মানুষ নিজের পথেই হাঁটে",
      note: "About character",
      location: "p. 42",
      tags: ["character", "craft"],
      favourite: true,
      bookTitle: "আদর্শ হিন্দু হোটেল",
      bookTitleRomanized: "Adarsha Hindu Hotel",
      authors: ["Bibhutibhushan Bandyopadhyay"],
    },
    {
      id: "2",
      workId: "w2",
      kind: "note",
      text: null,
      note: "Remind myself to reread chapter 3.",
      location: "ch. 3",
      tags: ["reread"],
      favourite: false,
      bookTitle: "Piranesi",
      bookTitleRomanized: null,
      authors: ["Susanna Clarke"],
    },
  ];

  it("matches Bengali script and romanized queries phonetically", () => {
    expect(
      filterHighlights(items, { query: "adarsha" }).map((i) => i.id),
    ).toEqual(["1"]);
    expect(
      filterHighlights(items, { query: "আদর্শ" }).map((i) => i.id),
    ).toEqual(["1"]);
    expect(filterHighlights(items, { query: "রেনসি" })).toEqual([]);
    expect(
      filterHighlights(items, { query: "chapter" }).map((i) => i.id),
    ).toEqual(["2"]);
  });

  it("filters by book, tag, kind and favourites", () => {
    expect(filterHighlights(items, { bookId: "w2" }).map((i) => i.id)).toEqual([
      "2",
    ]);
    expect(filterHighlights(items, { tag: "CRAFT" }).map((i) => i.id)).toEqual([
      "1",
    ]);
    expect(filterHighlights(items, { kind: "note" }).map((i) => i.id)).toEqual([
      "2",
    ]);
    expect(
      filterHighlights(items, { favouritesOnly: true }).map((i) => i.id),
    ).toEqual(["1"]);
  });
});
