import { describe, expect, it } from "vitest";

import { computeYearLetter } from "./compute";
import { letterToMarkdown } from "./markdown";

describe("computeYearLetter", () => {
  const input = {
    currentYear: 2026,
    books: [
      {
        workId: "w1",
        title: "আদর্শ হিন্দু হোটেল",
        authors: ["Bibhutibhushan Bandyopadhyay"],
        reads: [
          {
            state: "finished" as const,
            finishedOn: "2026-03-14",
            rating: 10,
            reflection: "A warm, patient story.",
            format: "paperback" as const,
            language: "bn",
            pageCount: 220,
            durationMinutes: null,
          },
        ],
      },
      {
        workId: "w2",
        title: "Piranesi",
        authors: ["Susanna Clarke"],
        reads: [
          {
            state: "finished" as const,
            finishedOn: "2025-11-02",
            rating: 9,
            reflection: null,
            format: "audiobook" as const,
            language: "en",
            pageCount: null,
            durationMinutes: 420,
          },
        ],
      },
    ],
    highlights: [
      {
        id: "h1",
        workId: "w1",
        bookTitle: "আদর্শ হিন্দু হোটেল",
        authors: ["Bibhutibhushan Bandyopadhyay"],
        text: "A line worth keeping.",
        note: "Chapter 2",
        location: "p. 25",
        favourite: false,
        createdAt: "2026-03-10T10:00:00Z",
      },
      {
        id: "h2",
        workId: "w1",
        bookTitle: "আদর্শ হিন্দু হোটেল",
        authors: ["Bibhutibhushan Bandyopadhyay"],
        text: "Favourite line.",
        note: null,
        location: "p. 88",
        favourite: true,
        createdAt: "2026-03-12T10:00:00Z",
      },
    ],
  };

  it("summarizes a year with books, pages, reflections and highlights (favourites first)", () => {
    const letter = computeYearLetter(input, 2026);
    expect(letter.availableYears).toEqual([2026, 2025]);
    expect(letter.booksFinished).toBe(1);
    expect(letter.pagesRead).toEqual({ total: 220, books: 1 });
    expect(letter.formats).toEqual([{ key: "paperback", count: 1 }]);
    expect(letter.languages).toEqual([{ key: "bn", count: 1 }]);
    expect(letter.reflections).toHaveLength(1);
    expect(letter.highlights.map((h) => h.id)).toEqual(["h2", "h1"]);
  });

  it("produces clean Markdown for the year", () => {
    const letter = computeYearLetter(input, 2026);
    const md = letterToMarkdown(letter, {
      title: (y) => `My ${y} Reading Letter`,
      opening: (y, count) => `In ${y}, I finished ${count} book.`,
      emptyYear: (y) => `Nothing in ${y}.`,
      summaryHeading: "At a glance",
      pagesLine: (p, b) => `${p} pages across ${b} book`,
      listeningLine: (h, m, b) => `${h}h ${m}m across ${b}`,
      formatsHeading: "Formats",
      formatName: (f) => f,
      languagesHeading: "Languages",
      languageName: (c) => c ?? "Unknown",
      booksHeading: "Books finished",
      reflectionsHeading: "Reflections",
      highlightsHeading: "Highlights",
      by: (a) => `by ${a}`,
      closing: "Private.",
    });

    expect(md).toContain("# My 2026 Reading Letter");
    expect(md).toContain("220 pages across 1 book");
    expect(md).toContain(
      "**আদর্শ হিন্দু হোটেল** by Bibhutibhushan Bandyopadhyay (2026-03-14)",
    );
    expect(md).toContain("> A warm, patient story.");
    expect(md).toContain("> Favourite line.");
  });
});
