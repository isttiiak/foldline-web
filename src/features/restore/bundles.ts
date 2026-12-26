import type { FileBook } from "./file";
import { sizeOf } from "./file";
import { type Bundle, type Extras, RESTORE_LIMITS } from "./schemas";

/** Ids in the file to ids here (tags, shelves, statuses, fields). */
export type IdMap = Record<string, string>;

const known = (ids: IdMap, id: string): string | null =>
  Object.hasOwn(ids, id) ? ids[id]! : null;
const mapped = (ids: IdMap, list: string[]) => [
  ...new Set(list.flatMap((id) => known(ids, id) ?? [])),
];

/** Point a book at the tags, shelves, statuses and fields that are here. */
export function bundleHere(bundle: Bundle, ids: IdMap): Bundle {
  return {
    ...bundle,
    work: {
      ...bundle.work,
      custom_values: Object.fromEntries(
        Object.entries(bundle.work.custom_values).flatMap(([id, value]) => {
          const here = known(ids, id);
          return here ? [[here, value]] : [];
        }),
      ),
    },
    reads: bundle.reads.map(({ row, progress }) => ({
      progress,
      row: {
        ...row,
        custom_status_id: row.custom_status_id
          ? known(ids, row.custom_status_id)
          : null,
      },
    })),
    tags: mapped(ids, bundle.tags),
    shelves: mapped(ids, bundle.shelves),
  };
}

/** Point rules at what is here. One whose tag or shelf did not come back is left out. */
export function rulesHere(rules: Extras["rules"], ids: IdMap): Extras["rules"] {
  return rules.flatMap((rule) => {
    const { action, conditions } = rule;
    const target = known(
      ids,
      action.type === "add_tag" ? action.tagId : action.shelfId,
    );
    const tagId = conditions.tagId ? known(ids, conditions.tagId) : null;
    if (!target || (conditions.tagId && !tagId)) return [];
    return [
      {
        ...rule,
        conditions: { ...conditions, tagId },
        action:
          action.type === "add_tag"
            ? { ...action, tagId: target }
            : { ...action, shelfId: target },
      },
    ];
  });
}

/** Books already here: the same ISBN, or the same title and first author. */
export function booksToRestore(
  books: FileBook[],
  here: { isbns: string[]; keys: string[] },
): FileBook[] {
  const isbns = new Set(here.isbns);
  const keys = new Set(here.keys);
  return books.filter(
    (book) =>
      !book.isbns.some((isbn) => isbns.has(isbn)) &&
      !(book.key && keys.has(book.key)),
  );
}

/** Books split into requests, by count and by size. */
export function requests(books: Bundle[]): Bundle[][] {
  const out: Bundle[][] = [];
  let size = 0;
  for (const book of books) {
    const bytes = sizeOf(book);
    const last = out.at(-1);
    if (
      last &&
      last.length < RESTORE_LIMITS.books &&
      size + bytes <= RESTORE_LIMITS.requestBytes
    ) {
      last.push(book);
      size += bytes;
    } else {
      out.push([book]);
      size = bytes;
    }
  }
  return out;
}
