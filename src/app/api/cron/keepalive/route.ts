import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { cronSecret } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function authorized(header: string | null, secret: string): boolean {
  if (!header || !header.startsWith("Bearer ")) return false;
  const token = header.slice(7);
  if (!token) return false;
  return timingSafeEqual(digest(token), digest(secret));
}

export async function GET(request: Request) {
  const secret = cronSecret();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "not_configured" },
      { status: 503, headers: NO_STORE },
    );
  }

  if (!authorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from("profiles").select("id").limit(1);
  if (error) {
    return NextResponse.json(
      { ok: false, error: "database_error" },
      { status: 500, headers: NO_STORE },
    );
  }

  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
}
