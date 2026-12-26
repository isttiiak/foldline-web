import type { z } from "zod";

import { EXPORT_FORMAT, EXPORT_VERSION } from "@/features/export/build-export";
import type { EXPORTED_TABLES } from "@/features/export/server/collect-user-data";
import { bookKey } from "@/features/merge/duplicates";

import {
  type Bundle,
  copyRow,
  creditRow,
  editionRow,
  type Extras,
  fieldRow,
  goalRow,
  highlightRow,
  loanRow,
  profileRow,
  progressRow,
  readRow,
  RESTORE_LIMITS,
  ruleRow,
  type Setup,
  shelfRow,
  statusRow,
  tagRow,
  workRow,
} from "./schemas";

type Table = (typeof EXPORTED_TABLES)[number];

/** Every exported table: a new one fails typecheck here until it is decided. */
export const RESTORED_TABLES = {
  profiles: true,
  works: true,
  authors: true,
  work_authors: true,
  editions: true,
  reads: true,
  progress_events: true,
  reading_goals: true,
  tags: true,
  work_tags: true,
  shelves: true,
  shelf_items: true,
  custom_statuses: true,
  custom_fields: true,
  copies: true,
  loans: true,
  highlights: true,
  automation_rules: true,
  // Snapshots of changes made elsewhere mean nothing here.
  undo_entries: false,
} satisfies Record<Table, boolean>;

type Row = Record<string, unknown>;

/** A book from the file: ids of tags, shelves, statuses and fields are still the file's. */
export type FileBook = {
  bundle: Bundle;
  isbns: string[];
  key: string;
};

export type RestoreFile = {
  exportedAt: string;
  setup: Setup;
  books: FileBook[];
  extras: Extras;
  counts: {
    books: number;
    reads: number;
    progress: number;
    highlights: number;
    tags: number;
    shelves: number;
    goals: number;
    rules: number;
  };
  /** Rows that could not be read, or belong to nothing in the file. */
  skipped: number;
};

export type ReadRestoreResult =
  | { ok: true; file: RestoreFile }
  | { ok: false; reason: "unknown" | "newer" | "empty" };

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Read a "download my data" JSON file. Every row is checked on its own: a damaged one
 * is counted and left out, so the rest still comes back.
 */
export function readRestoreFile(text: string): ReadRestoreResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "unknown" };
  }
  if (!isRow(raw) || raw.format !== EXPORT_FORMAT || !isRow(raw.tables)) {
    return { ok: false, reason: "unknown" };
  }
  if (typeof raw.version !== "number" || raw.version < 1) {
    return { ok: false, reason: "unknown" };
  }
  if (raw.version > EXPORT_VERSION) return { ok: false, reason: "newer" };

  const tables = raw.tables;
  let skipped = 0;
  /** A table's rows; one that is missing (an older export) is empty. */
  const rows = (table: Table): Row[] => {
    const value = tables[table];
    if (!Array.isArray(value)) return [];
    return value.filter((row): row is Row => {
      if (!isRow(row)) skipped += 1;
      return isRow(row);
    });
  };
  const parse = <S extends z.ZodType>(
    schema: S,
    row: unknown,
  ): z.output<S> | null => {
    const parsed = schema.safeParse(row);
    if (parsed.success) return parsed.data;
    skipped += 1;
    return null;
  };
  const parseAll = <S extends z.ZodType>(schema: S, list: Row[]) =>
    list.flatMap((row) => {
      const parsed = parse(schema, row);
      return parsed === null ? [] : [parsed];
    });
  const withRef = (table: Table) =>
    rows(table).map((row) => ({ ...row, ref: row.id }));
  /** Rows by the row they belong to, in file order. */
  const groups = (table: Table, column: string) => {
    const map = new Map<unknown, Row[]>();
    for (const row of rows(table)) {
      const list = map.get(row[column]);
      if (list) list.push(row);
      else map.set(row[column], [row]);
    }
    return {
      /** Each group is taken once: what is left at the end belongs to nothing. */
      take(id: unknown): Row[] {
        const list = map.get(id) ?? [];
        map.delete(id);
        return list;
      },
      countLeft() {
        for (const list of map.values()) skipped += list.length;
      },
    };
  };
  const byPosition = (a: Row, b: Row) =>
    Number(a.position ?? 0) - Number(b.position ?? 0);

  const setup: Setup = {
    tags: parseAll(tagRow, withRef("tags")),
    statuses: parseAll(statusRow, withRef("custom_statuses").sort(byPosition)),
    fields: parseAll(fieldRow, withRef("custom_fields").sort(byPosition)),
    shelves: parseAll(shelfRow, withRef("shelves").sort(byPosition)),
  };
  const refs = (list: { ref: string }[]) => new Set(list.map((row) => row.ref));
  const tagRefs = refs(setup.tags);
  const statusRefs = refs(setup.statuses);
  const manualShelves = refs(setup.shelves.filter((s) => s.kind === "manual"));

  const names = new Map(rows("authors").map((row) => [row.id, row.name]));
  const credits = groups("work_authors", "work_id");
  const editions = groups("editions", "work_id");
  const reads = groups("reads", "work_id");
  const progress = groups("progress_events", "read_id");
  const workTags = groups("work_tags", "work_id");
  const shelfItems = groups("shelf_items", "work_id");
  const copies = groups("copies", "work_id");
  const loans = groups("loans", "copy_id");
  const highlights = groups("highlights", "work_id");

  const links = (list: Row[], column: string, known: Set<string>) => {
    const ids = list.flatMap((row) => {
      const id = row[column];
      if (typeof id === "string" && known.has(id)) return [id];
      skipped += 1;
      return [];
    });
    return [...new Set(ids)];
  };

  const counts = { reads: 0, progress: 0, highlights: 0 };
  const books = rows("works").flatMap((source): FileBook[] => {
    const work = parse(workRow, source);
    if (!work) return [];
    const bookEditions = parseAll(
      editionRow,
      editions.take(source.id).map((row) => ({ ...row, ref: row.id })),
    );
    if (bookEditions.length === 0) {
      skipped += 1;
      return [];
    }
    const editionRefs = refs(bookEditions);
    const editionRef = (id: unknown) =>
      typeof id === "string" && editionRefs.has(id) ? id : null;

    const bookReads = reads.take(source.id).flatMap((row) => {
      const status = row.custom_status_id;
      const read = parse(readRow, {
        ...row,
        ref: row.id,
        edition_ref: editionRef(row.edition_id),
        custom_status_id:
          typeof status === "string" && statusRefs.has(status) ? status : null,
      });
      return read
        ? [
            {
              row: read,
              progress: parseAll(progressRow, progress.take(row.id)),
            },
          ]
        : [];
    });
    const readRefs = refs(bookReads.map((read) => read.row));

    const seen = new Set<string>();
    const bundle: Bundle = {
      work,
      credits: parseAll(
        creditRow,
        credits
          .take(source.id)
          .sort(byPosition)
          .map((row) => ({ ...row, name: names.get(row.author_id) })),
      ).filter((credit) => {
        const key = `${credit.role}|${credit.name.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
      editions: bookEditions,
      reads: bookReads,
      tags: links(workTags.take(source.id), "tag_id", tagRefs),
      shelves: links(shelfItems.take(source.id), "shelf_id", manualShelves),
      copies: copies.take(source.id).flatMap((row) => {
        const copy = parse(copyRow, {
          ...row,
          edition_ref: editionRef(row.edition_id),
        });
        if (!copy) return [];
        // A copy can only be out once at a time.
        let out = false;
        const copyLoans = parseAll(loanRow, loans.take(row.id)).filter(
          (loan) => {
            if (loan.returned_on) return true;
            if (out) skipped += 1;
            const keep = !out;
            out = true;
            return keep;
          },
        );
        return [{ row: copy, loans: copyLoans }];
      }),
      highlights: parseAll(
        highlightRow,
        highlights.take(source.id).map((row) => ({
          ...row,
          read_ref:
            typeof row.read_id === "string" && readRefs.has(row.read_id)
              ? row.read_id
              : null,
        })),
      ),
    };
    if (sizeOf(bundle) > RESTORE_LIMITS.bookBytes) {
      skipped += 1;
      return [];
    }
    counts.reads += bundle.reads.length;
    counts.progress += bundle.reads.reduce((n, r) => n + r.progress.length, 0);
    counts.highlights += bundle.highlights.length;
    const firstAuthor = bundle.credits.find((c) => c.role === "author")?.name;
    return [
      {
        bundle,
        isbns: bookEditions.flatMap((e) => (e.isbn_13 ? [e.isbn_13] : [])),
        key: bookKey(work.title, firstAuthor),
      },
    ];
  });
  for (const group of [
    credits,
    editions,
    reads,
    progress,
    workTags,
    shelfItems,
    copies,
    loans,
    highlights,
  ]) {
    group.countLeft();
  }

  const profile = rows("profiles")[0];
  const settings = isRow(profile?.settings) ? profile.settings : {};
  const extras: Extras = {
    goals: parseAll(goalRow, rows("reading_goals")),
    rules: parseAll(ruleRow, rows("automation_rules")),
    profile: profile
      ? parse(profileRow, { ...profile, rating_scale: settings.rating_scale })
      : null,
  };

  const file: RestoreFile = {
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
    setup,
    books,
    extras,
    counts: {
      books: books.length,
      ...counts,
      tags: setup.tags.length,
      shelves: setup.shelves.length,
      goals: extras.goals.length,
      rules: extras.rules.length,
    },
    skipped,
  };
  const nothing =
    file.counts.books +
      file.counts.tags +
      file.counts.shelves +
      file.counts.goals +
      setup.statuses.length +
      setup.fields.length ===
    0;
  return nothing ? { ok: false, reason: "empty" } : { ok: true, file };
}

const encoder = new TextEncoder();
/** How many bytes this takes to send. */
export const sizeOf = (value: unknown) =>
  encoder.encode(JSON.stringify(value)).length;
