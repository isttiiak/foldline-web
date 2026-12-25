import { Zip, ZipPassThrough } from "fflate";

const AT_ONCE = 4;

/**
 * Fetch photos a few at a time and pack them into a zip, in the browser: they go
 * straight from storage to the reader. Photos that cannot be fetched are counted,
 * never fatal.
 */
export async function zipPhotos(
  photos: readonly { name: string; url: string | null }[],
  onProgress: (done: number) => void = () => {},
): Promise<{ zip: Blob; added: number; missing: number }> {
  const parts: BlobPart[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else parts.push(chunk as Uint8Array<ArrayBuffer>);
  });

  const queue = [...photos];
  let done = 0;
  let missing = 0;
  async function work() {
    for (let photo = queue.shift(); photo; photo = queue.shift()) {
      const bytes = await fetchBytes(photo.url);
      if (bytes) {
        // Photos are compressed already: store them as they are.
        const file = new ZipPassThrough(photo.name);
        zip.add(file);
        file.push(bytes, true);
      } else missing += 1;
      done += 1;
      onProgress(done);
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  zip.end();
  if (failure) throw failure;
  return {
    zip: new Blob(parts, { type: "application/zip" }),
    added: done - missing,
    missing,
  };
}

async function fetchBytes(url: string | null): Promise<Uint8Array | null> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
