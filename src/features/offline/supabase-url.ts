/**
 * Match Supabase Auth/REST requests so the service worker keeps them NetworkOnly
 * while still allowing signed Storage cover/avatar URLs to be cached.
 */
export function isSupabaseDataRequest(
  url: URL,
  configuredSupabaseUrl?: string | null,
): boolean {
  const configuredOrigin =
    configuredSupabaseUrl && URL.canParse(configuredSupabaseUrl)
      ? new URL(configuredSupabaseUrl).origin
      : null;
  const isSupabaseHost =
    url.hostname.endsWith(".supabase.co") ||
    (configuredOrigin !== null && url.origin === configuredOrigin);
  return isSupabaseHost && !url.pathname.startsWith("/storage/");
}
