import { NextResponse } from "next/server";
import { z } from "zod";

import { fetchCatalogueCover } from "@/features/covers/server/fetch-cover";
import {
  RATE_LIMITS,
  rateLimit,
} from "@/features/rate-limit/server/rate-limit";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const empty = (status: number, headers: Record<string, string> = {}) =>
  new NextResponse(null, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });

/**
 * The catalogue cover of one of the reader's editions, from our own address so a
 * photocard can draw it. The address comes from the edition, never from the request.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ editionId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return empty(401);
  const editionId = z.uuid().safeParse((await params).editionId);
  if (!editionId.success) return empty(400);
  const limit = await rateLimit(RATE_LIMITS.catalogueCover, user.id);
  if (!limit.ok) {
    return empty(429, { "retry-after": String(limit.retryAfterSeconds) });
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("editions")
    .select("cover_url")
    .eq("id", editionId.data)
    .maybeSingle();
  const cover = data?.cover_url
    ? await fetchCatalogueCover(data.cover_url)
    : null;
  if (!cover) return empty(404);
  return new NextResponse(cover.bytes, {
    headers: {
      "content-type": cover.type,
      "cache-control": "private, max-age=86400",
    },
  });
}
