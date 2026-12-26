"use server";

import { revalidatePath } from "next/cache";

import { signedInClient } from "@/features/books/server/guard";
import { saveSettings } from "@/features/profile/server/settings";
import { RATE_LIMITS } from "@/features/rate-limit/policies";
import type { ActionResult } from "@/lib/action-result";

import { regionSchema } from "../schemas";

/** Remember which region's books the reader wants to see on Discover. */
export async function saveRegionAction(region: unknown): Promise<ActionResult> {
  const parsed = regionSchema.safeParse(region);
  if (!parsed.success) return { status: "error", reason: "invalid" };
  const session = await signedInClient(RATE_LIMITS.profileUpdate);
  if (!session) return { status: "error", reason: "rateLimited" };
  const problem = await saveSettings(session.supabase, session.user.id, {
    region: parsed.data,
  });
  if (problem) {
    console.error(`[discover] region failed: ${problem}`);
    return { status: "error", reason: "generic" };
  }
  revalidatePath("/app/add");
  return { status: "saved" };
}
