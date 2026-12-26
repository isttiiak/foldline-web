import { z } from "zod";

import { COVER_DESIGNS, type CoverDesign } from "@/features/covers/designs";
import { toIsbn13 } from "@/features/metadata/isbn";
import { listedTitle } from "@/features/metadata/merge";
import type { BookCandidate } from "@/features/metadata/types";
import type { CopyrightPrefill } from "./ocr/parse-copyright";
import { Constants } from "@/lib/supabase/database.types";
import { toAsciiDigits, uniqueNames } from "@/lib/text";

export const EDITION_FORMATS = Constants.public.Enums.edition_format;
export const READ_STATES = Constants.public.Enums.read_state;
export type EditionFormat = (typeof EDITION_FORMATS)[number];
export type ReadState = (typeof READ_STATES)[number];

export const BOOK_LIMITS = {
  title: 1000,
  author: 500,
  authors: 10,
  publisher: 500,
  published: 50,
  editionStatement: 200,
  boughtFrom: 500,
  description: 20000,
  series: 500,
  seriesPosition: 100000,
  count: 100000,
  coverBytes: 2 * 1024 * 1024,
} as const;

export const COVER_TYPES = ["image/webp", "image/jpeg", "image/png"] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

/** A publication date or year as typed; Bengali digits are stored as 0-9. */
const publishedText = optionalText(BOOK_LIMITS.published).transform((value) =>
  value ? toAsciiDigits(value) : null,
);

const optionalCount = z
  .number()
  .int()
  .min(1)
  .max(BOOK_LIMITS.count)
  .nullable()
  .optional()
  .transform((value) => value ?? null);

const nullableText = z.string().max(BOOK_LIMITS.description).nullable();
const providerId = z.string().max(100).optional();

/** A provider record echoed back by the form: used for locks, ids and the cover. */
export const candidateSchema = z.object({
  provider: z.enum(["openlibrary", "googlebooks"]),
  providerIds: z.object({
    openlibrary: z.object({ work: providerId, edition: providerId }).optional(),
    googlebooks: z.object({ volume: providerId }).optional(),
  }),
  title: z.string().max(BOOK_LIMITS.title),
  subtitle: nullableText,
  authors: z.array(z.string().max(BOOK_LIMITS.author)).max(50),
  description: nullableText,
  publisher: nullableText,
  publishedDate: nullableText,
  firstPublished: z.number().int().nullable().optional(),
  pageCount: z.number().int().nullable(),
  language: nullableText,
  isbn10: nullableText,
  isbn13: nullableText,
  coverUrl: z
    .string()
    .max(2000)
    .regex(/^https:\/\//)
    .nullable(),
  asListed: z
    .object({
      title: z.string().max(BOOK_LIMITS.title),
      authors: z.array(z.string().max(BOOK_LIMITS.author)).max(50),
    })
    .optional(),
}) satisfies z.ZodType<BookCandidate>;

/** A calendar date, YYYY-MM-DD. */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(value)));

/** An ISBN in any spelling, stored as ISBN-13 digits; empty means none. */
const isbnInput = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((value, ctx) => {
    if (!value) return null;
    const isbn = toIsbn13(value);
    if (!isbn) {
      ctx.addIssue({ code: "custom", message: "invalid ISBN" });
      return z.NEVER;
    }
    return isbn;
  });

const authorsInput = z
  .array(z.string().max(BOOK_LIMITS.author))
  .transform(uniqueNames)
  .pipe(z.array(z.string()).max(BOOK_LIMITS.authors));

/** Translators: same rules as authors; leaving them out means none. */
const translatorsInput = authorsInput
  .optional()
  .transform((value) => value ?? []);

/** The book as the form sends it (JSON in the `book` field of the FormData). */
export const addBookSchema = z.object({
  /** The title as printed, in any script (Bangla included). */
  title: z.string().trim().min(1).max(BOOK_LIMITS.title),
  /** The title in Latin letters, for a title in another script. */
  titleRomanized: optionalText(BOOK_LIMITS.title),
  subtitle: optionalText(BOOK_LIMITS.title),
  authors: authorsInput,
  translators: translatorsInput,
  /** For a translation: the title and language it was translated from. */
  originalTitle: optionalText(BOOK_LIMITS.title),
  originalLanguage: optionalText(35),
  format: z.enum(EDITION_FORMATS),
  pageCount: optionalCount,
  durationMinutes: optionalCount,
  publisher: optionalText(BOOK_LIMITS.publisher),
  /** Edition or printing as printed, e.g. "3rd printing, 2023". */
  editionStatement: optionalText(BOOK_LIMITS.editionStatement),
  publishedDate: publishedText,
  language: optionalText(35),
  isbn: isbnInput,
  /** Where the reader got this copy: a shop link or an address. */
  boughtFrom: optionalText(BOOK_LIMITS.boughtFrom),
  /** The designed cover shown when there is no photo or catalogue cover. */
  coverDesign: z.enum(COVER_DESIGNS).optional(),
  /** True when the reader picked the design on purpose (it then beats a catalogue cover). */
  coverDesignChosen: z.boolean().optional(),
  description: optionalText(BOOK_LIMITS.description),
  state: z.enum(READ_STATES),
  /** The reader's local date (YYYY-MM-DD) for "started" or "finished". */
  date: isoDate.optional(),
  /** The provider record the form was prefilled from, if any. */
  candidate: candidateSchema
    .nullable()
    .optional()
    .transform((value) => value ?? null),
});

export type AddBookInput = z.input<typeof addBookSchema>;
export type AddBookValues = z.output<typeof addBookSchema>;
/** Form fields that can be flagged invalid (the cover photo travels as a file). */
export type AddBookField = keyof AddBookInput | "cover";

export type AddBookState =
  | { status: "idle" }
  | {
      status: "added";
      workId: string;
      title: string;
      coverSaved: boolean;
      enrichEditionId?: string;
    }
  | { status: "duplicate"; title: string }
  | {
      status: "error";
      reason: "invalid" | "generic" | "rateLimited" | "tooMany";
      fields?: AddBookField[];
    };

/** Dates a new read gets from its state and the chosen day. */
export function readDates(state: ReadState, date: string | undefined) {
  switch (state) {
    case "reading":
    case "resting":
      return { started_on: date ?? null, finished_on: null, stopped_on: null };
    case "finished":
      return { started_on: null, finished_on: date ?? null, stopped_on: null };
    case "dnf":
      return { started_on: null, finished_on: null, stopped_on: date ?? null };
    default:
      return { started_on: null, finished_on: null, stopped_on: null };
  }
}

/** A provider candidate or scanned copyright page as initial form values. */
export function formValuesFrom(
  candidate: BookCandidate | null,
  /** An ISBN the reader typed that no catalogue knew. */
  typedIsbn = "",
  /** A title the reader searched before switching to "Add by hand". */
  typedTitle = "",
  /** Initial edition format, e.g. from the reader's preferred formats. */
  defaultFormat: EditionFormat = "paperback",
  /** Details scanned from a book's copyright or title page. */
  prefill?: CopyrightPrefill,
) {
  return {
    title: candidate?.title ?? prefill?.title ?? typedTitle,
    titleRomanized: listedTitle(candidate) ?? "",
    subtitle: candidate?.subtitle ?? "",
    authors: candidate?.authors ?? prefill?.authors ?? [],
    translators: [] as string[],
    originalTitle: "",
    originalLanguage: "",
    format: defaultFormat,
    pageCount: candidate?.pageCount ?? null,
    durationMinutes: null as number | null,
    publisher: candidate?.publisher ?? prefill?.publisher ?? "",
    editionStatement: prefill?.editionStatement ?? "",
    publishedDate: candidate?.publishedDate ?? prefill?.publishedDate ?? "",
    language: candidate?.language ?? prefill?.language ?? "",
    isbn: candidate?.isbn13 ?? candidate?.isbn10 ?? prefill?.isbn ?? typedIsbn,
    boughtFrom: "",
    description: candidate?.description ?? "",
  };
}

/** Build a ready-to-save Planned book payload for one-tap Quick add from search results. */
export function quickAddInput(
  candidate: BookCandidate,
  defaultFormat: EditionFormat = "paperback",
  coverDesign?: CoverDesign,
): AddBookInput {
  const rawIsbn = candidate.isbn13 ?? candidate.isbn10 ?? "";
  const validIsbn = rawIsbn ? (toIsbn13(rawIsbn) ?? "") : "";
  const rawPages = candidate.pageCount;
  const pageCount =
    defaultFormat !== "audiobook" &&
    rawPages !== null &&
    Number.isInteger(rawPages) &&
    rawPages >= 1 &&
    rawPages <= BOOK_LIMITS.count
      ? rawPages
      : null;

  return {
    title: candidate.title.trim().slice(0, BOOK_LIMITS.title),
    titleRomanized: listedTitle(candidate) ?? "",
    subtitle: (candidate.subtitle ?? "").slice(0, BOOK_LIMITS.title),
    authors: candidate.authors.slice(0, BOOK_LIMITS.authors),
    translators: [],
    originalTitle: "",
    originalLanguage: "",
    format: defaultFormat,
    pageCount,
    durationMinutes: null,
    publisher: (candidate.publisher ?? "").slice(0, BOOK_LIMITS.publisher),
    editionStatement: "",
    publishedDate: (candidate.publishedDate ?? "").slice(
      0,
      BOOK_LIMITS.published,
    ),
    language: (candidate.language ?? "").slice(0, 35),
    isbn: validIsbn,
    boughtFrom: "",
    coverDesign,
    coverDesignChosen: false,
    description: (candidate.description ?? "").slice(
      0,
      BOOK_LIMITS.description,
    ),
    state: "planned",
    candidate,
  };
}

/* Editing a book on its page. Keys are column names, so changed fields map to locks. */

/** Work columns a reader can edit (and so lock against enrichment). */
export const WORK_FIELDS = [
  "title",
  "title_romanized",
  "subtitle",
  "description",
  "series_name",
  "series_position",
  "original_title",
  "original_language",
] as const;
export type WorkField = (typeof WORK_FIELDS)[number];

/** Edition columns a reader can edit (and so lock against enrichment). */
export const EDITION_FIELDS = [
  "format",
  "isbn_13",
  "page_count",
  "duration_minutes",
  "publisher",
  "edition_statement",
  "published_date",
  "language",
  "bought_from",
  "title",
  "subtitle",
] as const;
export type EditionField = (typeof EDITION_FIELDS)[number];

export const workEditSchema = z.object({
  workId: z.uuid(),
  title: z.string().trim().min(1).max(BOOK_LIMITS.title),
  title_romanized: optionalText(BOOK_LIMITS.title),
  subtitle: optionalText(BOOK_LIMITS.title),
  description: optionalText(BOOK_LIMITS.description),
  series_name: optionalText(BOOK_LIMITS.series),
  series_position: z
    .number()
    .min(0)
    .max(BOOK_LIMITS.seriesPosition)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  original_title: optionalText(BOOK_LIMITS.title),
  original_language: optionalText(35),
  authors: authorsInput,
  translators: translatorsInput,
  /** Locked fields the reader asked to let the catalogues update again. */
  unlock: z.array(z.enum(WORK_FIELDS)).max(WORK_FIELDS.length).default([]),
});
export type WorkEditInput = z.input<typeof workEditSchema>;
export type WorkEditValues = z.output<typeof workEditSchema>;

const editionFields = {
  format: z.enum(EDITION_FORMATS),
  isbn_13: isbnInput,
  page_count: optionalCount,
  duration_minutes: optionalCount,
  publisher: optionalText(BOOK_LIMITS.publisher),
  edition_statement: optionalText(BOOK_LIMITS.editionStatement),
  published_date: publishedText,
  language: optionalText(35),
  bought_from: optionalText(BOOK_LIMITS.boughtFrom),
  title: optionalText(BOOK_LIMITS.title),
  subtitle: optionalText(BOOK_LIMITS.title),
};

export const editionEditSchema = z.object({
  editionId: z.uuid(),
  ...editionFields,
  unlock: z
    .array(z.enum(EDITION_FIELDS))
    .max(EDITION_FIELDS.length)
    .default([]),
});
export type EditionEditInput = z.input<typeof editionEditSchema>;

/** Choose a designed cover for an edition (null: let a catalogue cover win again). */
export const coverDesignSchema = z.object({
  editionId: z.uuid(),
  design: z.enum(COVER_DESIGNS).nullable(),
});

export const editionAddSchema = z.object({
  workId: z.uuid(),
  ...editionFields,
});
export type EditionAddInput = z.input<typeof editionAddSchema>;

type EditionColumns = Omit<z.output<typeof editionAddSchema>, "workId">;

/** Audiobooks are measured in minutes, everything else in pages. */
export function editionColumns<T extends EditionColumns>(values: T) {
  const audio = values.format === "audiobook";
  return {
    format: values.format,
    isbn_13: values.isbn_13,
    page_count: audio ? null : values.page_count,
    duration_minutes: audio ? values.duration_minutes : null,
    publisher: values.publisher,
    edition_statement: values.edition_statement,
    published_date: values.published_date,
    language: values.language,
    bought_from: values.bought_from,
    title: values.title,
    subtitle: values.subtitle,
  } satisfies Record<EditionField, unknown>;
}
