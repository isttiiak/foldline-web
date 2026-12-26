import { describe, expect, test } from "vitest";

import { bookSearchSchema } from "./schemas";
import {
  type BookSearch,
  EMPTY_SEARCH,
  googleBooksQuery,
  openLibraryQuery,
  searchParams,
} from "./search";

const search = (change: Partial<BookSearch>): BookSearch => ({
  ...EMPTY_SEARCH,
  ...change,
});

describe("openLibraryQuery", () => {
  test("plain words stay plain", () => {
    expect(openLibraryQuery(search({ q: "The  Odyssey" }))).toEqual({
      q: "the odyssey",
      sort: null,
      language: null,
    });
  });

  test("filters narrow every spelling of the words", () => {
    expect(
      openLibraryQuery(
        search({
          q: "লালসালু",
          author: "Waliullah",
          language: "bn",
          from: 1960,
          sort: "old",
        }),
        2026,
      ),
    ).toEqual({
      q: "((লালসালু) OR (lalosalu) OR (lalasalu)) AND author:(waliullah) AND language:ben AND first_publish_year:[1960 TO 2028]",
      sort: "old",
      language: "bn",
    });
  });

  test("newest first leaves out years that cannot be right", () => {
    expect(openLibraryQuery(search({ q: "poems", sort: "new" }), 2026)?.q).toBe(
      "(poems) AND first_publish_year:[* TO 2028]",
    );
  });

  test("typed query syntax is only words", () => {
    expect(
      openLibraryQuery(search({ q: '(a) OR title:"b" -c [d TO e]' }))?.q,
    ).toBe("a or title b c d to e");
    expect(openLibraryQuery(search({ q: "???" }))).toBeNull();
  });
});

describe("googleBooksQuery", () => {
  test("uses its own field names", () => {
    expect(
      googleBooksQuery(
        search({ q: "poems", author: "Jibanananda Das", sort: "new" }),
      ),
    ).toEqual({
      q: "poems inauthor:jibanananda inauthor:das",
      language: null,
      newest: true,
    });
  });

  test("is not asked for what it cannot do", () => {
    expect(googleBooksQuery(search({ q: "poems", to: 1950 }))).toBeNull();
    expect(googleBooksQuery(search({ q: "poems", sort: "title" }))).toBeNull();
    expect(googleBooksQuery(search({ language: "bn" }))).toBeNull();
  });
});

describe("bookSearchSchema", () => {
  const parse = (input: Record<string, string>) =>
    bookSearchSchema.safeParse(input);

  test("reads back what the browser sends", () => {
    const wanted = search({
      q: "গল্প",
      publisher: "Ananda",
      language: "bn",
      from: 1950,
      to: 1990,
      sort: "new",
    });
    const result = parse(Object.fromEntries(searchParams(wanted)));
    expect(result.data).toEqual(wanted);
  });

  test("refuses a search for everything, and unknown values", () => {
    expect(parse({}).success).toBe(false);
    expect(parse({ q: "a" }).success).toBe(false);
    expect(parse({ from: "1950", sort: "new" }).success).toBe(false);
    expect(parse({ language: "bn" }).success).toBe(true);
    expect(parse({ q: "odyssey", language: "zz" }).success).toBe(false);
    expect(parse({ q: "odyssey", sort: "trending" }).success).toBe(false);
    expect(parse({ q: "odyssey", from: "19" }).success).toBe(false);
  });
});
