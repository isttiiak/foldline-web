/** Where catalogue covers come from: the only outside images the app shows. */
export const COVER_IMAGE_ORIGINS = [
  "https://covers.openlibrary.org",
  "https://books.google.com",
  "https://books.googleusercontent.com",
  "https://lh3.googleusercontent.com",
];

/**
 * Where those send the browser on to. Open Library keeps its covers on archive.org, and
 * the content policy checks every step of the way, not only the first address.
 */
export const COVER_REDIRECT_ORIGINS = [
  "https://archive.org",
  "https://*.us.archive.org",
];
