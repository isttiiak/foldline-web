import { describe, expect, test } from "vitest";

import { candidateHref } from "./links";
import { isComing, monthsAhead, publishedOn } from "./published";
import { isRegion, REGION_CODES, regionForZone } from "./regions";
import { DISCOVER_ROWS, rowQueries } from "./rows";
import { discoverQuerySchema, workIdSchema } from "./schemas";

const TODAY = "2026-12-27";
const asked = (...args: Parameters<typeof rowQueries>) =>
  rowQueries(...args).map((query) => query.q);

describe("publication dates", () => {
  test.each([
    ["2026-10-27", "2026-10-27"],
    ["2026-12", "2026-12"],
    ["2027", "2027"],
    ["October 20, 2026", "2026-10-20"],
    ["7 April 2026", "2026-04-07"],
    ["26th July 2023", "2023-07-26"],
    ["January 2027", "2027-01"],
    ["Aug 30, 2019", "2019-08-30"],
    ["01/12/2027", "2027-01-12"],
    ["27/01/2023", "2023-01-27"],
    ["27.05.2022", "2022-05-27"],
    ["27-01-2023", "2023-01-27"],
  ])("%s is %s", (written, expected) => {
    expect(publishedOn(written)).toBe(expected);
  });

  test.each([null, "", "20??", "undated", "13/13/2026", "2009 (Reprint)"])(
    "%s cannot be read",
    (written) => expect(publishedOn(written)).toBeNull(),
  );

  test("a book is coming only when its date says so for certain", () => {
    expect(isComing("January 2027", TODAY)).toBe(true);
    expect(isComing("2026-12-28", TODAY)).toBe(true);
    expect(isComing("2026-12-27", TODAY)).toBe(false);
    expect(isComing("December 2026", TODAY)).toBe(false);
    expect(isComing("2026", TODAY)).toBe(false);
    expect(isComing(null, TODAY)).toBe(false);
  });

  test("the months ahead include this one", () => {
    expect(monthsAhead("2026-11-30")).toEqual([
      "november",
      "nov",
      '"2026-11"',
      "december",
      "dec",
      '"2026-12"',
    ]);
  });
});

describe("regions", () => {
  test("a time zone suggests one, and an unknown zone none", () => {
    expect(regionForZone("Asia/Dhaka")).toBe("BD");
    expect(regionForZone("Asia/Calcutta")).toBe("IN");
    expect(regionForZone("UTC")).toBeNull();
    expect(regionForZone(null)).toBeNull();
  });

  test("only listed codes count", () => {
    expect(isRegion("IN-WB")).toBe(true);
    expect(isRegion("toString")).toBe(false);
    expect(isRegion(1)).toBe(false);
  });
});

describe("rows", () => {
  test("every row is bounded and never ordered by popularity", () => {
    for (const row of DISCOVER_ROWS) {
      const queries = rowQueries(row, "BD", TODAY);
      expect(queries.length).toBeGreaterThan(0);
      for (const query of queries) {
        expect(query.sort).toBeNull();
        expect(query.q).toMatch(
          /first_publish_year|language:ben|publish_place/,
        );
      }
    }
  });

  test("new books reach into last year only while this one is young", () => {
    expect(asked("new", null, TODAY)[0]).toContain("[2026 TO 2026]");
    expect(asked("new", null, "2027-02-01")[0]).toContain("[2026 TO 2027]");
  });

  test("coming soon asks for the next years apart from the rest of this one", () => {
    const [next, rest] = asked("soon", null, TODAY);
    expect(next).toContain("first_publish_year:[2027 TO 2028]");
    expect(rest).toContain(
      "first_publish_year:2026 AND publish_date:(december",
    );
  });

  test("a region row needs a region, and shows its own language", () => {
    expect(rowQueries("region", null, TODAY)).toEqual([]);
    const [french] = rowQueries("region", "FR", TODAY);
    expect(french).toMatchObject({ language: "fr" });
    expect(french!.q).toContain('publish_place:("paris"');
    expect(french!.q).toContain("language:fre");
    expect(rowQueries("region", "BD", TODAY)[0]).toMatchObject({
      language: "bn",
    });
  });

  test("every region's language is one Open Library knows", () => {
    for (const region of REGION_CODES) {
      expect(asked("region", region, TODAY)[0]).not.toContain("null");
    }
  });
});

describe("addresses", () => {
  test("a book links to its details, as the edition it was found as", () => {
    const book = (ids: object) =>
      ({ providerIds: ids }) as Parameters<typeof candidateHref>[0];
    expect(
      candidateHref(book({ openlibrary: { work: "OL1W", edition: "OL2M" } })),
    ).toBe("/app/discover/OL1W?edition=OL2M");
    expect(candidateHref(book({ googlebooks: { volume: "x" } }))).toBeNull();
  });

  test("only catalogue ids and known rows are accepted", () => {
    expect(workIdSchema.safeParse("OL45804W").success).toBe(true);
    expect(workIdSchema.safeParse('OL1W" OR *').success).toBe(false);
    expect(discoverQuerySchema.parse({ row: "bengali" })).toEqual({
      row: "bengali",
      region: null,
      page: 1,
    });
    for (const bad of [
      { row: "trending" },
      { row: "new", page: "99" },
      { row: "region", region: "XX" },
    ]) {
      expect(discoverQuerySchema.safeParse(bad).success).toBe(false);
    }
  });
});
