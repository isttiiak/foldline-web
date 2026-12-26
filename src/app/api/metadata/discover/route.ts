import type { NextRequest } from "next/server";

import { discoverQuerySchema } from "@/features/discover/schemas";
import { discoverRow } from "@/features/discover/server/catalogue";
import {
  guardMetadataRequest,
  lookupResponse,
  metadataError,
} from "@/features/metadata/server/respond";

/** One row of Discover: `GET /api/metadata/discover?row=bengali&page=1`. Signed-in only. */
export async function GET(request: NextRequest) {
  const denied = await guardMetadataRequest();
  if (denied) return denied;

  const parsed = discoverQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  if (!parsed.success) return metadataError("invalid_input", 400);

  const { row, region, page } = parsed.data;
  const today = new Date().toISOString().slice(0, 10);
  return lookupResponse(await discoverRow(row, region, page, today));
}
