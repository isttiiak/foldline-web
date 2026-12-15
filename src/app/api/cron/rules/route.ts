import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import type { Supabase } from "@/features/books/server/guard";
import { reconcileRulesForLibrary } from "@/features/automation/server/engine";
import { parseRuleRow } from "@/features/automation/server/queries";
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

/**
 * Optional nightly reconciliation endpoint for automation rules.
 * Fails soft when migration 0015 has not been applied yet.
 */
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

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("automation_rules")
    .select(
      "id, user_id, name, trigger, conditions, action, enabled, created_at",
    )
    .eq("enabled", true);

  if (error) {
    if (error.code === "PGRST205") {
      return NextResponse.json(
        { ok: true, applied: 0, pendingMigration: true },
        { status: 200, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { ok: false, error: "database_error" },
      { status: 500, headers: NO_STORE },
    );
  }

  const byUser = new Map<
    string,
    NonNullable<ReturnType<typeof parseRuleRow>>[]
  >();
  for (const row of data) {
    const parsed = parseRuleRow(row);
    if (!parsed) continue;
    byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), parsed]);
  }

  let applied = 0;
  for (const [userId, rules] of byUser.entries()) {
    applied += await reconcileRulesForLibrary(
      admin as unknown as Supabase,
      rules,
      userId,
    );
  }

  return NextResponse.json(
    { ok: true, users: byUser.size, applied },
    { status: 200, headers: NO_STORE },
  );
}
