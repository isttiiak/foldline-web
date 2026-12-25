import { z } from "zod";

import {
  ruleActionSchema,
  ruleConditionsSchema,
  RULE_TRIGGERS,
} from "@/features/automation/schemas";
import {
  BOOK_LIMITS,
  EDITION_FORMATS,
  READ_STATES,
} from "@/features/books/schemas";
import {
  COPY_LIMITS,
  LOAN_DIRECTIONS,
  OWNERSHIPS,
} from "@/features/copies/schemas";
import { COVER_IMAGE_ORIGINS } from "@/features/covers/origins";
import { fieldInputSchema, statusInputSchema } from "@/features/custom/schemas";
import { RATING_SCALES } from "@/features/custom/schemas";
import {
  daysBetween,
  GOAL_LIMITS,
  GOAL_METRICS,
  GOAL_PERIODS,
} from "@/features/goals/schemas";
import {
  HIGHLIGHT_KINDS,
  HIGHLIGHT_LIMITS,
} from "@/features/highlights/schemas";
import { PROFILE_LIMITS } from "@/features/profile/schemas";
import { PROGRESS_LIMITS } from "@/features/progress/schemas";
import { READ_LIMITS } from "@/features/reads/schemas";
import {
  SHELF_LIMITS,
  smartQuerySchema,
  TAG_TONES,
  tagNameSchema,
} from "@/features/shelves/schemas";
import { Constants } from "@/lib/supabase/database.types";

/*
 * The rows of a Foldline export, as restoring them needs them. The browser checks the
 * file with these and the server checks what the browser sends with them again. `ref`
 * is an id from the file: only ever used to connect rows, never stored.
 */

export const RESTORE_LIMITS = {
  fileBytes: 100 * 1024 * 1024,
  zipBytes: 300 * 1024 * 1024,
  /** Books in one request, unless its size is reached first. */
  books: 100,
  requestBytes: 800 * 1024,
  /** One book larger than this cannot be sent (the server accepts 4 MB). */
  bookBytes: 3.5 * 1024 * 1024,
  setupRows: 2000,
} as const;

const enums = Constants.public.Enums;
const ref = z.uuid();
/** A real calendar date (the database refuses 30 February). */
const isoDate = z.iso.date();
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const day = isoDate.nullish().transform((value) => value ?? null);
const moment = z.iso.datetime({ offset: true });
const count = z
  .number()
  .int()
  .min(1)
  .max(2_147_483_647)
  .nullish()
  .transform((value) => value ?? null);
const locks = z.array(z.string().max(40)).max(40).catch([]);

export const tagRow = z.object({
  ref,
  name: tagNameSchema,
  tone: z.enum(TAG_TONES).nullable().catch(null),
  created_at: moment,
});
export const statusRow = statusInputSchema.extend({ ref, created_at: moment });
export const fieldRow = z
  .looseObject({ ref, created_at: moment })
  .transform((row, ctx) => {
    const field = fieldInputSchema.safeParse(row);
    if (!field.success) {
      ctx.addIssue({ code: "custom", message: "not a field" });
      return z.NEVER;
    }
    return { ref: row.ref, created_at: row.created_at, ...field.data };
  });
export const shelfRow = z
  .object({
    ref,
    name: z.string().trim().min(1).max(SHELF_LIMITS.shelfName),
    description: text(SHELF_LIMITS.description),
    kind: z.enum(enums.shelf_kind),
    query: smartQuerySchema.nullish().transform((value) => value ?? null),
    created_at: moment,
  })
  .refine((shelf) => (shelf.kind === "smart") === (shelf.query !== null));

export const workRow = z.object({
  title: z.string().trim().min(1).max(BOOK_LIMITS.title),
  title_romanized: text(BOOK_LIMITS.title),
  subtitle: text(BOOK_LIMITS.title),
  original_title: text(BOOK_LIMITS.title),
  original_language: text(35),
  description: text(BOOK_LIMITS.description),
  series_name: text(BOOK_LIMITS.series),
  series_position: z
    .number()
    .min(0)
    .nullish()
    .transform((value) => value ?? null),
  field_locks: locks,
  custom_values: z.record(z.string(), z.unknown()).catch({}),
  created_at: moment,
});
export const creditRow = z.object({
  name: z.string().trim().min(1).max(BOOK_LIMITS.author),
  role: z.enum(enums.work_author_role),
  position: z.number().int().min(0).max(32_767),
});
export const editionRow = z.object({
  ref,
  title: text(BOOK_LIMITS.title),
  subtitle: text(BOOK_LIMITS.title),
  format: z.enum(EDITION_FORMATS),
  isbn_10: z
    .string()
    .regex(/^[0-9]{9}[0-9X]$/)
    .nullable()
    .catch(null),
  isbn_13: z
    .string()
    .regex(/^97[89][0-9]{10}$/)
    .nullable()
    .catch(null),
  publisher: text(BOOK_LIMITS.publisher),
  edition_statement: text(BOOK_LIMITS.editionStatement),
  published_date: text(BOOK_LIMITS.published),
  page_count: count,
  duration_minutes: count,
  language: text(35),
  bought_from: text(BOOK_LIMITS.boughtFrom),
  // Only catalogues the app shows covers from.
  cover_url: z
    .url()
    .max(2000)
    .refine((url) => COVER_IMAGE_ORIGINS.includes(new URL(url).origin))
    .nullable()
    .catch(null),
  cover_design: z.string().min(1).max(40).nullable().catch(null),
  provider_ids: z
    .record(z.string().max(50), z.json())
    .refine((ids) => JSON.stringify(ids).length <= 2000)
    .catch({}),
  field_locks: locks,
  created_at: moment,
});
export const progressRow = z
  .object({
    occurred_at: moment,
    unit: z.enum(enums.progress_unit),
    value: z.number().min(0).max(PROGRESS_LIMITS.value),
    fraction: z
      .number()
      .min(0)
      .max(1)
      .nullish()
      .transform((value) => value ?? null),
    source: z.enum(enums.progress_source).catch("manual"),
    device: text(100),
    created_at: moment,
  })
  .refine((entry) => entry.unit !== "percent" || entry.value <= 100);
export const readRow = z
  .object({
    ref,
    edition_ref: ref.nullable(),
    state: z.enum(READ_STATES),
    started_on: day,
    finished_on: day,
    stopped_on: day,
    rating: z.number().int().min(1).max(10).nullable().catch(null),
    reflection: text(READ_LIMITS.reflection),
    /** Already the id it has here. */
    custom_status_id: z.uuid().nullable(),
    created_at: moment,
  })
  // The database refuses an end before the start; drop the start then.
  .transform((read) => {
    const early = [read.finished_on, read.stopped_on].some(
      (end) => read.started_on && end && end < read.started_on,
    );
    return early ? { ...read, started_on: null } : read;
  });
export const loanRow = z
  .object({
    direction: z.enum(LOAN_DIRECTIONS),
    person: z.string().trim().min(1).max(COPY_LIMITS.person),
    started_on: isoDate,
    due_on: day,
    returned_on: day,
    note: text(COPY_LIMITS.note),
    created_at: moment,
  })
  .refine(
    (loan) =>
      (!loan.due_on || loan.due_on >= loan.started_on) &&
      (!loan.returned_on || loan.returned_on >= loan.started_on),
  );
export const copyRow = z.object({
  edition_ref: ref.nullable(),
  ownership: z.enum(OWNERSHIPS),
  location: text(COPY_LIMITS.location),
  acquired_on: day,
  note: text(COPY_LIMITS.note),
  created_at: moment,
});
export const highlightRow = z
  .object({
    read_ref: ref.nullable(),
    kind: z.enum(HIGHLIGHT_KINDS),
    text: text(HIGHLIGHT_LIMITS.text),
    note: text(HIGHLIGHT_LIMITS.note),
    location: text(HIGHLIGHT_LIMITS.location),
    tags: z
      .array(z.string().min(1).max(HIGHLIGHT_LIMITS.tag))
      .max(HIGHLIGHT_LIMITS.tags)
      .catch([]),
    favourite: z.boolean().catch(false),
    source: z.enum(["manual", "kindle", "koreader", "import"]).catch("manual"),
    source_hash: text(128),
    created_at: moment,
  })
  .refine((item) => item.text || item.note);

/** One book with everything that hangs on it. */
export const bundleSchema = z.object({
  work: workRow,
  credits: z.array(creditRow).max(200),
  editions: z.array(editionRow).min(1).max(500),
  reads: z
    .array(z.object({ row: readRow, progress: z.array(progressRow) }))
    .max(5000),
  /** Ids of tags and manual shelves as they are here. */
  tags: z.array(z.uuid()).max(500),
  shelves: z.array(z.uuid()).max(500),
  copies: z
    .array(z.object({ row: copyRow, loans: z.array(loanRow).max(5000) }))
    .max(1000),
  highlights: z.array(highlightRow),
});
export type Bundle = z.output<typeof bundleSchema>;

const undoId = z.uuid().nullable();
export const setupSchema = z.object({
  tags: z.array(tagRow).max(RESTORE_LIMITS.setupRows),
  statuses: z.array(statusRow).max(RESTORE_LIMITS.setupRows),
  fields: z.array(fieldRow).max(RESTORE_LIMITS.setupRows),
  shelves: z.array(shelfRow).max(RESTORE_LIMITS.setupRows),
  /** From an attempt that stopped, so one undo covers both. */
  undoId,
});
export type Setup = Omit<z.output<typeof setupSchema>, "undoId">;

export const restoreBooksSchema = z.object({
  books: z.array(bundleSchema).min(1).max(RESTORE_LIMITS.books),
  undoId,
});

export const goalRow = z
  .object({
    metric: z.enum(GOAL_METRICS),
    period: z.enum(GOAL_PERIODS),
    starts_on: isoDate,
    ends_on: isoDate,
    target: z.number().int().min(1),
    label: text(GOAL_LIMITS.label),
    hidden: z.boolean().catch(false),
    celebrated_at: moment.nullable().catch(null),
    created_at: moment,
  })
  .refine((goal) => {
    const span = daysBetween(goal.starts_on, goal.ends_on);
    return (
      goal.target <= GOAL_LIMITS.maxTarget[goal.metric] &&
      span >= 0 &&
      span <= GOAL_LIMITS.maxSpanDays
    );
  });
export const ruleRow = z.object({
  name: z.string().trim().min(1).max(80),
  trigger: z.enum(RULE_TRIGGERS),
  conditions: ruleConditionsSchema,
  action: ruleActionSchema,
  enabled: z.boolean().catch(false),
  created_at: moment,
});
/** Profile details that only fill gaps. */
export const profileRow = z.object({
  bio: text(PROFILE_LIMITS.bio).catch(null),
  preferred_formats: z.array(z.enum(EDITION_FORMATS)).catch([]),
  favourite_genres: z
    .array(z.string().trim().min(1).max(PROFILE_LIMITS.genre))
    .max(PROFILE_LIMITS.genres)
    .catch([]),
  rating_scale: z.enum(RATING_SCALES).nullable().catch(null),
});
export const extrasSchema = z.object({
  goals: z.array(goalRow).max(RESTORE_LIMITS.setupRows),
  rules: z.array(ruleRow).max(RESTORE_LIMITS.setupRows),
  profile: profileRow.nullable(),
  undoId,
});
export type Extras = Omit<z.output<typeof extrasSchema>, "undoId">;
