import { unzip } from "fflate";

import { BOOK_LIMITS } from "@/features/books/schemas";
import { matchesImageMagic } from "@/lib/image-magic";

import type { IdMap } from "./bundles";

const AT_ONCE = 4;
/** Cover photos and one profile photo: more than an account can keep. */
const MAX_FILES = 1100;
const COVER = /^covers\/.*-([0-9a-f-]{36})\.(webp|jpe?g|png)$/i;
const AVATAR = /^profile-photo\.(webp|jpe?g|png)$/i;

const typeOf = (extension: string) =>
  extension.toLowerCase().startsWith("j")
    ? "image/jpeg"
    : `image/${extension.toLowerCase()}`;

export type RestoredPhoto = {
  /** The edition it goes to, or null for the profile photo. */
  editionId: string | null;
  file: File;
};

/**
 * The photos in a "Your photos" zip that belong to the books just restored. Null when
 * the file is not a zip. Everything else in it is left packed.
 */
export function photosIn(
  zip: Uint8Array,
  editions: IdMap,
): Promise<RestoredPhoto[] | null> {
  let files = 0;
  const target = (name: string) => {
    const ref = COVER.exec(name)?.[1];
    if (ref) return Object.hasOwn(editions, ref) ? editions[ref]! : undefined;
    return AVATAR.test(name) ? null : undefined;
  };
  return new Promise((resolve) => {
    unzip(
      zip,
      {
        filter: (entry) =>
          target(entry.name) !== undefined &&
          entry.originalSize <= BOOK_LIMITS.coverBytes &&
          (files += 1) <= MAX_FILES,
      },
      (error, entries) => {
        if (error) return resolve(null);
        resolve(
          Object.entries(entries).flatMap(([name, bytes]) => {
            const type = typeOf(name.split(".").at(-1) ?? "");
            if (!matchesImageMagic(bytes, type)) return [];
            const file = new File([bytes as Uint8Array<ArrayBuffer>], "photo", {
              type,
            });
            return [{ editionId: target(name) ?? null, file }];
          }),
        );
      },
    );
  });
}

/** Send photos a few at a time. Returns how many came back and how many did not. */
export async function sendPhotos(
  photos: RestoredPhoto[],
  send: (photo: RestoredPhoto) => Promise<"saved" | "kept" | "failed">,
  onProgress: (done: number) => void,
): Promise<{ added: number; missing: number }> {
  const queue = [...photos];
  let done = 0;
  let added = 0;
  let missing = 0;
  async function work() {
    for (let photo = queue.shift(); photo; photo = queue.shift()) {
      const outcome = await send(photo).catch(() => "failed" as const);
      if (outcome === "saved") added += 1;
      if (outcome === "failed") missing += 1;
      done += 1;
      onProgress(done);
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return { added, missing };
}
