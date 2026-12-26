import "server-only";

import { chunkItems } from "@/lib/supabase/paginate";
import { uniqueNames } from "@/lib/text";

import type { Supabase } from "./guard";

const IN_CHUNK_SIZE = 100;
/** Names travel in the address, where a Bangla letter takes nine characters. */
const NAMES_PER_READ = 25;

/** The reader's author rows for these names: existing ones reused, the rest created. */
export async function authorIds(
  supabase: Supabase,
  names: string[],
): Promise<{ ids: Map<string, string>; created: string[] } | null> {
  const ids = new Map<string, string>();
  if (names.length === 0) return { ids, created: [] };

  for (const batch of chunkItems(names, NAMES_PER_READ)) {
    const { data: existing, error } = await supabase
      .from("authors")
      .select("id, name")
      .in("name", batch);
    if (error) return null;
    for (const author of existing) {
      ids.set(author.name.toLowerCase(), author.id);
    }
  }

  const missing = names.filter((name) => !ids.has(name.toLowerCase()));
  if (missing.length === 0) return { ids, created: [] };
  const { data: inserted, error: insertError } = await supabase
    .from("authors")
    .insert(missing.map((name) => ({ name })))
    .select("id, name");
  if (insertError) return null;
  for (const author of inserted) ids.set(author.name.toLowerCase(), author.id);
  return { ids, created: inserted.map((author) => author.id) };
}

/** Author ids credited on a work (any role), to tidy up after a change. */
export async function creditedAuthorIds(
  supabase: Supabase,
  workId: string,
): Promise<string[]> {
  const { data } = await supabase
    .from("work_authors")
    .select("author_id")
    .eq("work_id", workId);
  return (data ?? []).map((credit) => credit.author_id);
}

/** Work credits for authors then translators, in the order given. */
export function creditRows(
  workId: string,
  authors: string[],
  translators: string[],
  ids: Map<string, string>,
) {
  const rows = (names: string[], role: "author" | "translator", from: number) =>
    names.map((name, i) => ({
      work_id: workId,
      author_id: ids.get(name.toLowerCase())!,
      role,
      position: from + i,
    }));
  return [
    ...rows(authors, "author", 0),
    ...rows(translators, "translator", authors.length),
  ];
}

/**
 * Replace a work's author and translator credits (other roles are kept).
 * Returns false when a write failed.
 */
export async function setCredits(
  supabase: Supabase,
  workId: string,
  authors: string[],
  translators: string[],
): Promise<boolean> {
  const resolved = await authorIds(
    supabase,
    uniqueNames([...authors, ...translators]),
  );
  if (!resolved) return false;

  const { error: deleteError } = await supabase
    .from("work_authors")
    .delete()
    .eq("work_id", workId)
    .in("role", ["author", "translator"]);
  if (deleteError) return false;

  const credits = creditRows(workId, authors, translators, resolved.ids);
  if (credits.length === 0) return true;
  const { error } = await supabase.from("work_authors").insert(credits);
  return !error;
}

/** Delete those of these authors who are no longer credited on any of the reader's books. */
export async function pruneAuthors(
  supabase: Supabase,
  candidates: string[],
): Promise<void> {
  const ids = [...new Set(candidates)];
  if (ids.length === 0) return;
  const stillCredited = new Set<string>();
  for (const batch of chunkItems(ids, IN_CHUNK_SIZE)) {
    const { data, error } = await supabase
      .from("work_authors")
      .select("author_id")
      .in("author_id", batch);
    if (error) return;
    for (const credit of data) stillCredited.add(credit.author_id);
  }
  const unused = ids.filter((id) => !stillCredited.has(id));
  if (unused.length === 0) return;
  for (const batch of chunkItems(unused, IN_CHUNK_SIZE)) {
    const { error: deleteError } = await supabase
      .from("authors")
      .delete()
      .in("id", batch);
    if (deleteError) {
      console.error(`[books] author tidy-up failed: ${deleteError.message}`);
    }
  }
}
