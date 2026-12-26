import { marcLanguage } from "@/features/metadata/providers/normalize";
import type { OpenLibraryQuery } from "@/features/metadata/search";

import { monthsAhead } from "./published";
import { type Region, regionInfo } from "./regions";

/** The rows of the Discover tab, in the order they are shown. */
export const DISCOVER_ROWS = [
  "new",
  "bengali",
  "soon",
  "region",
  "bengaliNew",
  "bengaliStories",
] as const;
export type DiscoverRowId = (typeof DISCOVER_ROWS)[number];

/** Books asked for at once, and how many times "Show more" can ask again. */
export const ROW_PAGE = 40;
export const ROW_MAX_PAGE = 5;

const WITH_COVER = "cover_i:[1 TO *]";
/** School question banks fill every catalogue's newest books. */
const NO_SCHOOL_BOOKS =
  '-title:(cbse OR icse OR neet OR jee OR "question bank" OR "sample papers" OR workbook) AND -publisher:(educart OR oswaal)';
/** Books in few editions are the ones that belong to a place, not world bestsellers. */
const FEW_EDITIONS = "edition_count:[1 TO 6]";
const TO_READ =
  "subject:(fiction OR literature OR poetry OR stories OR history OR biography)";
const BENGALI_STORIES =
  'subject:("bengali fiction" OR "bengali poetry" OR "bengali drama" OR "short stories, bengali")';

const years = (from: number, to: number) =>
  `first_publish_year:[${from} TO ${to}]`;

/**
 * What a row asks Open Library for: nothing for a region row without a region, and two
 * questions for "coming soon", where this year's books would crowd out the next one's.
 * Every row is bounded, and in the catalogue's own order. `today` is YYYY-MM-DD.
 */
export function rowQueries(
  row: DiscoverRowId,
  region: Region | null,
  today: string,
): OpenLibraryQuery[] {
  const year = Number(today.slice(0, 4));
  // Early in a year there is little of it yet.
  const newSince = Number(today.slice(5, 7)) <= 4 ? year - 1 : year;
  const ask = (
    clauses: string[],
    language: string | null,
  ): OpenLibraryQuery => ({
    q: clauses.join(" AND "),
    sort: null,
    language,
  });
  switch (row) {
    case "new":
      return [
        ask(
          ["language:eng", years(newSince, year), WITH_COVER, NO_SCHOOL_BOOKS],
          "en",
        ),
      ];
    case "soon":
      return [
        years(year + 1, year + 2),
        `first_publish_year:${year} AND publish_date:(${monthsAhead(today).join(" OR ")})`,
      ].map((when) =>
        ask(["language:(eng OR ben)", when, WITH_COVER, NO_SCHOOL_BOOKS], null),
      );
    case "bengali":
      return [ask(["language:ben", "-language:eng", WITH_COVER], "bn")];
    case "bengaliNew":
      return [ask(["language:ben", years(year - 8, year), WITH_COVER], "bn")];
    case "bengaliStories":
      return [ask(["language:ben", "-language:eng", BENGALI_STORIES], "bn")];
    case "region": {
      if (!region) return [];
      const info = regionInfo(region);
      const language = info.language ?? null;
      const bengali = region === "BD" || region === "IN-WB";
      return [
        ask(
          [
            `publish_place:(${info.places.map((place) => `"${place}"`).join(" OR ")})`,
            ...(language ? [`language:${marcLanguage(language)}`] : []),
            ...(info.recent
              ? [years(year - 5, year), "subject:fiction"]
              : [TO_READ]),
            FEW_EDITIONS,
            WITH_COVER,
          ],
          bengali ? "bn" : language,
        ),
      ];
    }
  }
}
