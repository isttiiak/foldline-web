/** Paths under this prefix require a signed-in user. */
export const PROTECTED_PREFIX = "/app";
export const LOGIN_PATH = "/login";
export const AUTH_CALLBACK_PATH = "/auth/callback";

export function isProtectedPath(pathname: string): boolean {
  return (
    pathname === PROTECTED_PREFIX || pathname.startsWith(`${PROTECTED_PREFIX}/`)
  );
}

const SENTINEL_ORIGIN = "https://foldline.invalid";

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** Only allow same-site relative redirects, never `//evil.com`, `/\evil.com` or absolute URLs. */
export function safeNextPath(next: string | null | undefined): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\") ||
    hasControlChar(next)
  ) {
    return PROTECTED_PREFIX;
  }
  try {
    if (new URL(next, SENTINEL_ORIGIN).origin !== SENTINEL_ORIGIN) {
      return PROTECTED_PREFIX;
    }
  } catch {
    return PROTECTED_PREFIX;
  }
  return next;
}

/** Absolute callback URL that returns the user to `next` after signing in. */
export function callbackUrl(origin: string, next?: string | null): string {
  const url = new URL(AUTH_CALLBACK_PATH, origin);
  url.searchParams.set("next", safeNextPath(next));
  return url.toString();
}
