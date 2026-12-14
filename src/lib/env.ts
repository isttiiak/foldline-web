import { z } from "zod";

const publicSchema = z.object({
  // The project base URL only, e.g. https://abc.supabase.co (not the /rest/v1/ Data API URL).
  NEXT_PUBLIC_SUPABASE_URL: z
    .url()
    .refine(
      (value) => !URL.canParse(value) || new URL(value).pathname === "/",
      {
        message:
          "must be the base project URL without a path such as /rest/v1/",
      },
    ),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

const serverSchema = publicSchema.extend({
  SUPABASE_SECRET_KEY: z.string().min(1),
});

function fail(error: z.ZodError): never {
  const keys = error.issues
    .map((issue) => `${issue.path.join(".")} (${issue.message})`)
    .join(", ");
  throw new Error(
    `Missing or invalid environment variables: ${keys}. Copy .env.example to .env.local and fill them in.`,
  );
}

/**
 * Public Supabase config. Read lazily (not at import time) so builds and tests
 * that never touch Supabase do not need the variables. Next.js inlines
 * NEXT_PUBLIC_* only for direct `process.env.X` access, hence the explicit object.
 */
export function publicEnv() {
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return parsed.success ? parsed.data : fail(parsed.error);
}

/**
 * Secret that unlocks the dev-only test sign-in route, or null when unset or
 * too short (the route then stays a 404). Never set it on Vercel.
 */
export function devLoginSecret(): string | null {
  const parsed = z.string().min(32).safeParse(process.env.DEV_LOGIN_SECRET);
  return parsed.success ? parsed.data : null;
}

/**
 * Secret that authenticates scheduled keep-alive calls (e.g. cron-job.org ->
 * /api/cron/keepalive). Returns null when unset or shorter than 16 characters
 * so the route stays closed.
 */
export function cronSecret(): string | null {
  const parsed = z.string().min(16).safeParse(process.env.CRON_SECRET);
  return parsed.success ? parsed.data : null;
}

const metadataSchema = z.object({
  OPEN_LIBRARY_CONTACT_EMAIL: z.email().optional().catch(undefined),
  GOOGLE_BOOKS_API_KEY: z.string().min(1).optional().catch(undefined),
});

/**
 * Metadata provider config, all optional. Without a contact email Open Library is
 * skipped (it must be sent in the User-Agent); without a key Google Books uses its
 * smaller anonymous quota.
 */
export function metadataEnv() {
  return metadataSchema.parse({
    OPEN_LIBRARY_CONTACT_EMAIL:
      process.env.OPEN_LIBRARY_CONTACT_EMAIL || undefined,
    GOOGLE_BOOKS_API_KEY: process.env.GOOGLE_BOOKS_API_KEY || undefined,
  });
}

/** Server-only config including the secret key. Only `src/lib/supabase/admin.ts` may use it. */
export function serverEnv() {
  const parsed = serverSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  });
  return parsed.success ? parsed.data : fail(parsed.error);
}
