import { describe, expect, test } from "vitest";

import { isCandidateOnShelf, shelfFinder, toShelfKeySets } from "./shelf-match";

describe("isCandidateOnShelf", () => {
  const shelf = toShelfKeySets({
    isbns: ["9780140268867"],
    keys: ["dune|frankherbert", "আদর্শহিন্দুহোটেল|বিভূতিভূষণবন্দ্যোপাধ্যায়"],
  });

  test("matches by ISBN-13 even when title or author differs", () => {
    expect(
      isCandidateOnShelf(
        {
          title: "Homer's Odyssey",
          authors: ["Someone Else"],
          isbn13: "9780140268867",
          isbn10: null,
        },
        shelf,
      ),
    ).toBe(true);
  });

  test("matches a book added under the catalogue's own spelling", () => {
    expect(
      isCandidateOnShelf(
        {
          title: "কে কথা কয়",
          authors: ["হুমায়ূন আহমেদ"],
          isbn13: null,
          isbn10: null,
          asListed: { title: "Dune", authors: ["Frank Herbert"] },
        },
        shelf,
      ),
    ).toBe(true);
  });

  test("normalises ISBN-10 to ISBN-13 for matching", () => {
    expect(
      isCandidateOnShelf(
        {
          title: "Another Edition",
          authors: [],
          isbn13: null,
          isbn10: "0140268863",
        },
        shelf,
      ),
    ).toBe(true);
  });

  test("matches by titleKey + firstAuthor ignoring case, articles, accents and subtitles", () => {
    const sets = toShelfKeySets({
      isbns: [],
      keys: ["cafe|herbert", "odyssey|homer"],
    });
    expect(
      isCandidateOnShelf(
        {
          title: "The Café: A Novel",
          authors: ["Herbert", "Co-Author"],
          isbn13: null,
          isbn10: null,
        },
        sets,
      ),
    ).toBe(true);
    expect(
      isCandidateOnShelf(
        {
          title: "Odyssey (Penguin Classics)",
          authors: ["Homer"],
          isbn13: null,
          isbn10: null,
        },
        sets,
      ),
    ).toBe(true);
  });

  test("does not match when the first author differs or nothing is on the shelf", () => {
    const sets = toShelfKeySets({
      isbns: ["9780140268867"],
      keys: ["dune|frankherbert"],
    });
    expect(
      isCandidateOnShelf(
        {
          title: "Dune",
          authors: ["Brian Herbert"],
          isbn13: null,
          isbn10: null,
        },
        sets,
      ),
    ).toBe(false);
    expect(
      isCandidateOnShelf(
        {
          title: "A Wizard of Earthsea",
          authors: ["Ursula K. Le Guin"],
          isbn13: "9780547773742",
          isbn10: null,
        },
        sets,
      ),
    ).toBe(false);
  });
});

test("shelfFinder names the reader's book by catalogue id, ISBN or title", () => {
  const find = shelfFinder({
    works: [["OL1W", "by-work"]],
    isbns: [["9780140268867", "by-isbn"]],
    keys: [["dune|frankherbert", "by-title"]],
  });
  const nothing = {
    providerIds: {},
    title: "Unknown",
    authors: [],
    isbn13: null,
    isbn10: null,
  };
  expect(
    find({ ...nothing, providerIds: { openlibrary: { work: "OL1W" } } }),
  ).toBe("by-work");
  expect(find({ ...nothing, isbn13: "9780140268867" })).toBe("by-isbn");
  expect(find({ ...nothing, title: "Dune", authors: ["Frank Herbert"] })).toBe(
    "by-title",
  );
  expect(
    find({ ...nothing, providerIds: { openlibrary: { work: "OL2W" } } }),
  ).toBeNull();
});
