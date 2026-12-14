# Foldline: Security Audit & Improvement Checklist

Audited version: `v1.2.0` (`foldline.bustandeen.com`)

Use this checklist to fix security issues, logical bugs, book-finding gaps, UX improvements, and free-tier database keep-alive.

---

## 1. Security Audit Items (`SEC-01` to `SEC-09`)

### High Severity

- [x] **SEC-01: Open Redirect via Control-Character Bypass in `safeNextPath`**
  - **Location:** `src/features/auth/paths.ts` (`safeNextPath`), used by `src/app/auth/callback/route.ts`
  - **Issue:** `safeNextPath` only rejects strings not starting with `/`, or starting with `//` or `/\`. Under the WHATWG URL parser, ASCII tab (`\t`), CR (`\r`), and LF (`\n`) are stripped before parsing, so `next=/\t/evil.com` passes `safeNextPath` and `new URL(next, origin)` redirects to `https://evil.com/`.
  - **Fix:** Reject any ASCII control characters (`/[\u0000-\u001f\u007f]/`) and backslashes (`\\`), verify `new URL(next, "https://foldline.invalid").origin === "https://foldline.invalid"`, and add unit tests in `src/features/auth/paths.test.ts`.

- [x] **SEC-02: Missing HTTP Security Headers (Clickjacking, MIME Sniffing, CSP)**
  - **Location:** `next.config.ts`
  - **Issue:** Only `Cache-Control: no-cache` for `/serwist/:path*` is configured. Missing `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Content-Security-Policy` (`frame-ancestors 'none'`).
  - **Fix:** Add security headers in `next.config.ts` for `source: "/(.*)"`, ensuring CSP allows `self`, the Supabase project origin (`NEXT_PUBLIC_SUPABASE_URL`), `covers.openlibrary.org`, `books.google.com`, `books.googleusercontent.com`, `lh3.googleusercontent.com`, inline styles/scripts required by Next.js/Tailwind/theme, and `frame-ancestors 'none'`. Verify with `pnpm build` and `pnpm test:e2e`.

### Medium Severity

- [x] **SEC-03: Disabled `requestMagicLink` Server Action Remains Publicly Callable**
  - **Location:** `src/features/auth/server/actions.ts` (`requestMagicLink`)
  - **Issue:** Magic link sign-in is disabled in the UI (`AUTH_METHODS.magicLink = false`), but `requestMagicLink` is still exported as a `"use server"` action and can be invoked directly to trigger Supabase's free-tier email quota.
  - **Fix:** Guard `requestMagicLink` with `if (!AUTH_METHODS.magicLink) return { status: "error", reason: "generic" };` at the top of the action.

- [x] **SEC-04: Unbounded JSONB / Array Columns on User-Writable Tables (Free-Tier Storage DoS)**
  - **Location:** `supabase/migrations/` (new migration `0013_security_hardening.sql`)
  - **Issue:** Authenticated users can call PostgREST directly with their JWT. Several columns lack DB-level size constraints:
    - `profiles.settings` (missing `jsonb_typeof(settings) = 'object'` and `pg_column_size(settings) <= 8000`)
    - `profiles.timezone` (missing `char_length(timezone) <= 100`)
    - `works.field_locks` and `editions.field_locks` (missing `cardinality(field_locks) <= 50` and `pg_column_size(field_locks) <= 2000`)
    - `authors.provider_ids` and `editions.provider_ids` (missing `pg_column_size(provider_ids) <= 4000`)
  - **Fix:** Create `supabase/migrations/0013_security_hardening.sql` with these constraints + pgTAP test in `supabase/tests/database/0013_security_hardening.test.sql` + update `docs/MIGRATIONS.md`. (Follow `CLAUDE.md` Migration handoff: never push to remote Supabase.)

- [x] **SEC-05: Image Uploads Trust Client MIME Type Without Magic-Byte Verification**
  - **Location:** `src/features/books/server/covers.ts`, `src/features/profile/server/actions.ts`
  - **Issue:** Server actions check `file.type` and `file.size` without verifying leading magic bytes (`RIFF....WEBP`, `FF D8 FF` JPEG, `89 50 4E 47` PNG).
  - **Fix:** Add a shared server helper (e.g. in `src/lib/images-server.ts` or `src/lib/image-magic.ts` with unit tests) that reads the first 12 bytes of the `File` and validates the magic bytes match the declared MIME type before uploading to Storage.

- [x] **SEC-06: `requestOrigin()` Trusts `origin` / `x-forwarded-host` Headers**
  - **Location:** `src/features/auth/server/actions.ts` (`requestOrigin`)
  - **Issue:** Builds `redirectTo` from request headers rather than the canonical `NEXT_PUBLIC_SITE_URL` in production.
  - **Fix:** In production (`process.env.NODE_ENV === "production"`), prefer `siteUrl()` from `src/lib/site.ts` when `NEXT_PUBLIC_SITE_URL` is configured.

### Low / Informational

- [x] **SEC-07: Inconsistent `anon` Grants on `public.profiles`**
  - **Location:** `supabase/migrations/0013_security_hardening.sql`
  - **Issue:** `0001_create_profiles.sql` did not revoke `insert, update, delete, truncate` from `anon` on `public.profiles` (unlike `0003`-`0011`). Keep `select` only if `keepalive.yml` continues querying `profiles` with the publishable key; otherwise revoke all from `anon`.
  - **Fix:** Revoke `insert, update, delete, truncate` on `public.profiles` from `anon` in `0013_security_hardening.sql` (and verify with pgTAP).

- [x] **SEC-08: Unhandled `URIError` on Malformed Percent-Encoding**
  - **Location:** `src/app/api/metadata/isbn/[isbn]/route.ts`, `src/features/books/parse-input.ts`
  - **Issue:** `decodeURIComponent(...)` throws an unhandled `URIError` on malformed percent-encoding (500 on API route, client crash on broken URL paste).
  - **Fix:** Wrap `decodeURIComponent` in `try/catch` (returning `invalid_input` 400 on the API route and falling back to raw `url.pathname` in `parse-input.ts`), plus unit tests.

- [x] **SEC-09: Service Worker `supabase.co` Host Check Breaks on Custom Domains**
  - **Location:** `src/worker/sw.ts`
  - **Issue:** Hardcodes `url.hostname.endsWith(".supabase.co")`.
  - **Fix:** Also check against `process.env.NEXT_PUBLIC_SUPABASE_URL` hostname when available so custom Supabase domains stay `NetworkOnly`.

---

## 2. Logical Bugs (Next Batch)

- [x] **BUG-01:** Paginate past the 1,000-row cap in `getLibrary`, `getStats`, and `getPaletteBooks` (and pass matched IDs in `getLibrary` search).
- [x] **BUG-02:** Chunk `.or()` and `.in()` deletes in `src/features/undo/server/undo.ts` to prevent `414 URI Too Long`, and avoid deleting the undo row before replay succeeds.
- [x] **BUG-03:** Include rereads in `getStats` finished totals/pages/pace.
- [x] **BUG-04:** Refresh UI after background ISBN enrichment completes.
- [x] **BUG-05:** Preserve search query when switching to "Add by hand" or clicking Back in `AddBookFlow`.

---

## 3. Seamless Book Discovery & Free Keep-Alive Cron (Later Batches)

- [x] Query Open Library + Google Books in parallel in `searchBooks`, merge & deduplicate results.
- [x] Smarter URL parsing (Google Books, Open Library, Goodreads/Rokomari title slugs).
- [x] Bengali-aware search (TODO item #3) + search `title_romanized`, `original_title`, `subtitle`, `series_name`, ISBN, tags.
- [x] Add keep-alive cron endpoint (`/api/cron/keepalive`) protected by `CRON_SECRET` for an external free scheduler (such as `cron-job.org`, avoiding Vercel Hobby cron limits) so Supabase stays alive even if GitHub Actions pauses after 60 days of repo inactivity.
