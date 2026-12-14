import { describe, expect, test } from "vitest";

import { searchRank, type SearchableBook } from "./match";
import { phoneticKey } from "./phonetic";
import { hasBanglaScript, romanizeBangla } from "./romanize";

describe("romanizeBangla and phoneticKey", () => {
  test("detects Bangla script", () => {
    expect(hasBanglaScript("আদর্শ হিন্দু হোটেল")).toBe(true);
    expect(hasBanglaScript("Adarsha Hindu Hotel")).toBe(false);
  });

  test("collapses real Bengali title spelling variants to matching phonetic keys", () => {
    expect(phoneticKey("আদর্শ")).toBe(phoneticKey("adarsha"));
    expect(phoneticKey("adarsh")).toBe(phoneticKey("adarsha"));
    expect(phoneticKey("প্রোডাক্টিভ")).toBe(phoneticKey("productive"));
    expect(phoneticKey("পথের")).toBe(phoneticKey("pather"));
    expect(phoneticKey("পাঁচালী")).toBe(phoneticKey("panchali"));
  });

  test("romanizes Bangla titles into readable Latin queries for Open Library", () => {
    expect(romanizeBangla("পথের পাঁচালী")).toContain("pother");
    expect(romanizeBangla("আদর্শ")).toMatch(/^a/i);
  });
});

describe("searchRank", () => {
  const adarsha: SearchableBook = {
    title: "আদর্শ হিন্দু হোটেল",
    titleRomanized: "Adarsha Hindu Hotel",
    authors: ["বিভূতিভূষণ বন্দ্যোপাধ্যায়"],
    isbns: ["9789848254547"],
    tags: ["classic", "bengali"],
  };

  const productive: SearchableBook = {
    title: "প্রোডাক্টিভ মুসলিম",
    subtitle: "Where Faith Meets Productivity",
    originalTitle: "The Productive Muslim",
    seriesName: "Mindful Living",
    authors: ["Mohammed Faris"],
  };

  test("matches Bangla books with Latin queries and vice versa", () => {
    expect(searchRank(adarsha, "adarsha")).toBe(0);
    expect(searchRank(adarsha, "adarsh")).toBe(0);
    expect(searchRank(adarsha, "আদর্শ")).toBe(0);
    expect(searchRank(productive, "productive")).not.toBeNull();
    expect(searchRank(productive, "প্রোডাক্টিভ")).toBe(0);
  });

  test("matches romanized title, original title, subtitle, series, ISBN and tags", () => {
    expect(searchRank(productive, "faith meets")).not.toBeNull();
    expect(searchRank(productive, "mindful living")).not.toBeNull();
    expect(searchRank(adarsha, "978-984-825454-7")).toBe(0);
    expect(searchRank(adarsha, "৯৭৮৯৮৪৮২৫৪৫৪৭")).toBe(0);
    expect(searchRank(adarsha, "classic")).toBe(2);
    expect(searchRank(adarsha, "nonexistent")).toBeNull();
  });
});
