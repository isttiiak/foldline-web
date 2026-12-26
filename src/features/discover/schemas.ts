import { z } from "zod";

import { REGION_CODES } from "./regions";
import { DISCOVER_ROWS, ROW_MAX_PAGE } from "./rows";

export const workIdSchema = z.string().regex(/^OL\d{1,12}W$/);
export const editionIdSchema = z.string().regex(/^OL\d{1,12}M$/);
export const authorIdSchema = z.string().regex(/^OL\d{1,12}A$/);
export const rowIdSchema = z.enum(DISCOVER_ROWS);
export const regionSchema = z.enum(REGION_CODES);

/** `?row=bengali&region=BD&page=2` */
export const discoverQuerySchema = z.object({
  row: rowIdSchema,
  region: regionSchema.nullish().transform((value) => value ?? null),
  page: z.coerce.number().int().min(1).max(ROW_MAX_PAGE).default(1),
});
