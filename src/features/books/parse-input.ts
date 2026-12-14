import { toIsbn13 } from "@/features/metadata/isbn";

/** What the "Find your book" box should do with what was typed or pasted. */
export type FindIntent =
  | { kind: "empty" }
  | { kind: "isbn"; isbn13: string }
  | { kind: "invalidIsbn" }
  | { kind: "unsupportedUrl" }
  | { kind: "search"; query: string };

const MIN_QUERY = 2;

/** Something that is clearly meant as an ISBN: digits, spaces, hyphens, maybe an X. */
const ISBN_LIKE = /^(?:isbn(?:-1[03])?:?\s*)?[\d][\d\s-]{8,16}[\dxX]$/i;

/** ISBN-shaped tokens inside a URL (Amazon /dp/<ISBN-10>, /isbn/<ISBN-13>, ?isbn=...). */
const ISBN_TOKEN =
  /(?:^|[^\dA-Za-z])(97[89]\d{10}|\d{9}[\dXx])(?=$|[^\dA-Za-z])/g;

function safeDecodePathname(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

function isbnFromUrl(url: URL): string | null {
  const haystack = `${safeDecodePathname(url.pathname)} ${url.search}`;
  for (const match of haystack.matchAll(ISBN_TOKEN)) {
    const isbn = toIsbn13(match[1]);
    if (isbn) return isbn;
  }
  return null;
}

function cleanSlug(raw: string): string | null {
  const cleaned = raw
    .replace(/[_+-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length < MIN_QUERY || /^\d+$/.test(cleaned)) return null;
  return cleaned.slice(0, 200);
}

function queryFromUrl(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = safeDecodePathname(url.pathname);

  if (host === "goodreads.com" || host.endsWith(".goodreads.com")) {
    const match = path.match(/^\/book\/show\/\d+[.-]([^/]+)/i);
    if (match) return cleanSlug(match[1]);
  }

  if (host === "rokomari.com" || host.endsWith(".rokomari.com")) {
    const match = path.match(/^\/book\/\d+\/([^/]+)/i);
    if (match) return cleanSlug(match[1]);
  }

  if (host === "openlibrary.org" || host.endsWith(".openlibrary.org")) {
    const match = path.match(/^\/(?:works|books)\/OL\d+[WM]\/([^/]+)/i);
    if (match) return cleanSlug(match[1]);
  }

  const isGoogleBooks =
    /^books\.google\.[a-z.]+$/.test(host) ||
    ((host === "google.com" || host.endsWith(".google.com")) &&
      path.startsWith("/books"));
  if (isGoogleBooks) {
    const edition = path.match(/^\/books\/edition\/([^/]+)\/[^/]+/i);
    if (edition) return cleanSlug(edition[1]);
    const about = path.match(/^\/books\/about\/([^/]+?)(?:\.html)?(?:\/|$)/i);
    if (about) return cleanSlug(about[1]);
    const q = url.searchParams.get("q") ?? url.searchParams.get("dq");
    if (q) {
      const stripped = q
        .replace(/\b(?:intitle|inauthor|inpublisher|subject):/gi, " ")
        .replace(/["']/g, " ");
      return cleanSlug(stripped);
    }
  }

  if (host === "play.google.com") {
    const match = path.match(/^\/store\/books\/details\/([^/]+)/i);
    if (match) return cleanSlug(match[1]);
  }

  return null;
}

export function parseFindInput(raw: string): FindIntent {
  const text = raw.trim();
  if (!text) return { kind: "empty" };

  if (/^https?:\/\//i.test(text) && URL.canParse(text)) {
    const url = new URL(text);
    const isbn13 = isbnFromUrl(url);
    if (isbn13) return { kind: "isbn", isbn13 };
    const query = queryFromUrl(url);
    return query ? { kind: "search", query } : { kind: "unsupportedUrl" };
  }

  const isbn13 = toIsbn13(text);
  if (isbn13) return { kind: "isbn", isbn13 };
  if (ISBN_LIKE.test(text)) return { kind: "invalidIsbn" };

  return text.length >= MIN_QUERY
    ? { kind: "search", query: text.slice(0, 200) }
    : { kind: "empty" };
}
