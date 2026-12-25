/*
 * Rate limit policies, generous for people and tight enough to stop abuse.
 * Windows are fixed (counted per whole window) and at most one day long.
 */

export type RateLimitPolicy = {
  name: string;
  limit: number;
  windowSeconds: number;
  /**
   * What the subject is: a signed-in user id, the caller's (hashed) IP or email, or
   * one shared counter for everyone (outgoing provider budgets).
   */
  per: "user" | "ip" | "email" | "global";
};

export const RATE_LIMITS = {
  googleSignIn: {
    name: "google-sign-in",
    per: "ip",
    limit: 20,
    windowSeconds: 600,
  },
  magicLinkIp: { name: "magic-link", per: "ip", limit: 5, windowSeconds: 3600 },
  magicLinkEmail: {
    name: "magic-link",
    per: "email",
    limit: 3,
    windowSeconds: 3600,
  },
  authCallback: {
    name: "auth-callback",
    per: "ip",
    limit: 30,
    windowSeconds: 600,
  },
  authSession: {
    name: "auth-session",
    per: "ip",
    limit: 20,
    windowSeconds: 600,
  },
  exportData: {
    name: "export-data",
    per: "user",
    limit: 10,
    windowSeconds: 3600,
  },
  deleteAccount: {
    name: "delete-account",
    per: "user",
    limit: 5,
    windowSeconds: 3600,
  },
  profileUpdate: {
    name: "profile-update",
    per: "user",
    limit: 30,
    windowSeconds: 600,
  },
  addBook: {
    name: "add-book",
    per: "user",
    limit: 60,
    windowSeconds: 600,
  },
  // Editing a book: details, editions, covers, reads and progress entries.
  bookEdit: {
    name: "book-edit",
    per: "user",
    limit: 300,
    windowSeconds: 600,
  },
  bookRefresh: {
    name: "book-refresh",
    per: "user",
    limit: 30,
    windowSeconds: 600,
  },
  // Setting up the library: tags, shelves, custom statuses and custom fields.
  libraryEdit: {
    name: "library-edit",
    per: "user",
    limit: 200,
    windowSeconds: 600,
  },
  // Changing many books at once, merging books or editions, and undoing those.
  bulkEdit: {
    name: "bulk-edit",
    per: "user",
    limit: 60,
    windowSeconds: 600,
  },
  // Moving in from Goodreads or StoryGraph: one call per batch of 50 books.
  importBooks: {
    name: "import-books",
    per: "user",
    limit: 150,
    windowSeconds: 600,
  },
  // Restoring an export: one call per request of up to 100 books.
  restoreLibrary: {
    name: "restore-library",
    per: "user",
    limit: 400,
    windowSeconds: 600,
  },
  // Photos of a restore, one at a time.
  restorePhotos: {
    name: "restore-photos",
    per: "user",
    limit: 2000,
    windowSeconds: 3600,
  },
  // Creating, changing, hiding and removing reading goals.
  goalEdit: {
    name: "goal-edit",
    per: "user",
    limit: 120,
    windowSeconds: 600,
  },
  // The command palette loads the reader's book list once each time it opens cold.
  paletteBooks: {
    name: "palette-books",
    per: "user",
    limit: 60,
    windowSeconds: 600,
  },
  metadataLookup: {
    name: "metadata-lookup",
    per: "user",
    limit: 120,
    windowSeconds: 600,
  },
  // Catalogue covers drawn on photocards.
  catalogueCover: {
    name: "catalogue-cover",
    per: "user",
    limit: 60,
    windowSeconds: 600,
  },
  // Open Library allows 3 requests per second from an identified app.
  openLibrary: {
    name: "openlibrary",
    per: "global",
    limit: 3,
    windowSeconds: 1,
  },
  googleBooks: {
    name: "googlebooks",
    per: "global",
    limit: 10,
    windowSeconds: 1,
  },
} as const satisfies Record<string, RateLimitPolicy>;

/** The single subject of a `per: "global"` policy. */
export const GLOBAL_SUBJECT = "all";

/** The counter key: `name:per:subject`. The subject is already hashed if sensitive. */
export function bucketFor(policy: RateLimitPolicy, subject: string): string {
  return `${policy.name}:${policy.per}:${subject}`.slice(0, 200);
}

/**
 * The caller's IP from proxy headers. On Vercel `x-forwarded-for` is set by the
 * platform (the first entry is the client). Falls back to a shared bucket.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
