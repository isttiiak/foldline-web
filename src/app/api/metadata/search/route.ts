import type { NextRequest } from "next/server";

import { bookSearchSchema } from "@/features/metadata/schemas";
import { searchBooks } from "@/features/metadata/server/lookup";
import {
  guardMetadataRequest,
  lookupResponse,
  metadataError,
} from "@/features/metadata/server/respond";

/** Book search for "Add book": `GET /api/metadata/search?q=…&author=…`. Signed-in only. */
export async function GET(request: NextRequest) {
  const denied = await guardMetadataRequest();
  if (denied) return denied;

  const parsed = bookSearchSchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  if (!parsed.success) return metadataError("invalid_input", 400);

  return lookupResponse(await searchBooks(parsed.data));
}
