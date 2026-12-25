import "server-only";

import { COVER_IMAGE_ORIGINS } from "@/features/covers/origins";
import { userAgent } from "@/features/metadata/server/http";
import { metadataEnv } from "@/lib/env";
import {
  ALLOWED_IMAGE_TYPES,
  type AllowedImageType,
  matchesImageMagic,
} from "@/lib/image-magic";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 8000;

export type CoverImage = {
  bytes: Uint8Array<ArrayBuffer>;
  type: AllowedImageType;
};

/** Open Library keeps its cover files on archive.org and redirects there. */
function isCoverHost(url: URL, redirected: boolean): boolean {
  if (url.protocol !== "https:" || url.port || url.username) return false;
  if (COVER_IMAGE_ORIGINS.includes(url.origin)) return true;
  return (
    redirected &&
    (url.hostname === "archive.org" || url.hostname.endsWith(".archive.org"))
  );
}

/** Read a body, giving up as soon as it is larger than a cover should be. */
async function readCapped(
  response: Response,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!response.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

/**
 * A catalogue cover, fetched by the server because some catalogues do not let other
 * sites reuse their images. Only known cover hosts are asked, redirects included, and
 * only real images come back. Null when there is none to be had; never throws.
 */
export async function fetchCatalogueCover(
  address: string,
): Promise<CoverImage | null> {
  try {
    const contact = metadataEnv().OPEN_LIBRARY_CONTACT_EMAIL;
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    let url = new URL(address);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (!isCoverHost(url, hop > 0)) return null;
      // Open Library is only asked with a contact address in the User-Agent.
      const openLibrary = url.hostname === "covers.openlibrary.org";
      if (openLibrary && !contact) return null;
      const response = await fetch(url, {
        headers:
          openLibrary && contact ? { "user-agent": userAgent(contact) } : {},
        redirect: "manual",
        cache: "no-store",
        signal,
      });
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) {
        await response.body?.cancel();
        url = new URL(next, url);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        return null;
      }
      const bytes = await readCapped(response);
      const type =
        bytes && ALLOWED_IMAGE_TYPES.find((t) => matchesImageMagic(bytes, t));
      return bytes && type ? { bytes, type } : null;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[covers] fetch failed: ${message}`);
  }
  return null;
}
