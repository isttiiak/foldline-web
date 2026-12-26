import "server-only";

import { getSessionUser } from "@/lib/auth";

import type { createClient } from "./server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const LINK_SECONDS = 2 * 60 * 60;
/** A link is handed out again while it has at least an hour left. */
const REUSE_MS = 60 * 60 * 1000;
const MAX_LINKS = 5000;

/**
 * Links made by this server, so the same photo keeps the same address and browsers
 * keep their copy. The reader's id is part of the key: storage decides who may have a
 * link when it is made, and nobody else is ever given that one.
 */
const links = new Map<string, { url: string; reuseUntil: number }>();

const keyFor = (userId: string, bucket: string, path: string) =>
  JSON.stringify([userId, bucket, path]);

/**
 * Links to photos in a private bucket. Paths the reader cannot read (or that no
 * longer exist) are simply left out.
 */
export async function signedLinks(
  supabase: Supabase,
  bucket: string,
  paths: string[],
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const user = await getSessionUser();
  if (!user) return urls;

  const now = Date.now();
  const missing: string[] = [];
  for (const path of new Set(paths)) {
    const known = links.get(keyFor(user.id, bucket, path));
    if (known && known.reuseUntil > now) urls.set(path, known.url);
    else missing.push(path);
  }
  if (missing.length === 0) return urls;

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(missing, LINK_SECONDS);
  if (error) {
    console.error(`[storage] ${bucket} links failed: ${error.message}`);
    return urls;
  }
  for (const item of data) {
    if (!item.path || !item.signedUrl) continue;
    urls.set(item.path, item.signedUrl);
    const key = keyFor(user.id, bucket, item.path);
    links.delete(key);
    links.set(key, { url: item.signedUrl, reuseUntil: now + REUSE_MS });
  }
  // The oldest make way: a Map keeps the order things were added in.
  for (const key of links.keys()) {
    if (links.size <= MAX_LINKS) break;
    links.delete(key);
  }
  return urls;
}
