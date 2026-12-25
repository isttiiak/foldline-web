import "server-only";

import type { Supabase } from "@/features/books/server/guard";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";

type Settings = { [key: string]: Json | undefined };

/** `profiles.settings` as an object, whatever the column holds. */
export function settingsObject(value: Json | null | undefined): Settings {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

/**
 * Change some of the reader's settings and keep the others, together with any
 * other profile columns. Returns what went wrong, or null once saved.
 */
export async function saveSettings(
  supabase: Supabase,
  userId: string,
  changes: Settings,
  columns: Omit<TablesUpdate<"profiles">, "settings"> = {},
): Promise<string | null> {
  const { data: row, error: readError } = await supabase
    .from("profiles")
    .select("settings")
    .eq("id", userId)
    .maybeSingle();
  if (!row) return readError?.message ?? "no profile";
  const { error } = await supabase
    .from("profiles")
    .update({
      ...columns,
      settings: { ...settingsObject(row.settings), ...changes },
    })
    .eq("id", userId);
  return error?.message ?? null;
}
