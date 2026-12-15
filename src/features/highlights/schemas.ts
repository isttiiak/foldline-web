import { z } from "zod";

import { uniqueNames } from "@/lib/text";

export const HIGHLIGHT_KINDS = ["highlight", "note", "bookmark"] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];

export const HIGHLIGHT_LIMITS = {
  text: 8000,
  note: 8000,
  location: 120,
  tags: 12,
  tag: 40,
} as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

const tagsInput = z
  .array(z.string().max(HIGHLIGHT_LIMITS.tag))
  .optional()
  .transform((value) => uniqueNames(value ?? []))
  .pipe(z.array(z.string()).max(HIGHLIGHT_LIMITS.tags));

export const highlightInputSchema = z
  .object({
    kind: z.enum(HIGHLIGHT_KINDS).default("highlight"),
    text: optionalText(HIGHLIGHT_LIMITS.text),
    note: optionalText(HIGHLIGHT_LIMITS.note),
    location: optionalText(HIGHLIGHT_LIMITS.location),
    tags: tagsInput,
    favourite: z.boolean().optional().default(false),
  })
  .refine((value) => Boolean(value.text?.trim() || value.note?.trim()), {
    message: "Enter a quote or a note.",
    path: ["text"],
  });

export const highlightCreateSchema = z.object({
  workId: z.uuid(),
  readId: z.uuid().nullable().optional(),
  highlight: highlightInputSchema,
});

export const highlightUpdateSchema = z.object({
  highlightId: z.uuid(),
  highlight: highlightInputSchema,
});

export const highlightIdSchema = z.object({
  highlightId: z.uuid(),
});

export const highlightFavouriteSchema = z.object({
  highlightId: z.uuid(),
  favourite: z.boolean(),
});

export type HighlightInput = z.input<typeof highlightInputSchema>;
export type HighlightValues = z.output<typeof highlightInputSchema>;
