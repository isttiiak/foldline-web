import { unzipSync } from "fflate";
import { afterEach, expect, test, vi } from "vitest";

import { zipPhotos } from "./photo-zip";

afterEach(() => vi.unstubAllGlobals());

test("packs every photo it can fetch and counts the ones it cannot", async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.endsWith("gone")) return new Response(null, { status: 404 });
    if (url.endsWith("down")) throw new Error("offline");
    return new Response(new TextEncoder().encode(url));
  });
  const progress: number[] = [];
  const photos = [
    ...Array.from({ length: 9 }, (_, n) => ({
      name: `covers/book-${n}.webp`,
      url: `https://photos.test/${n}`,
    })),
    { name: "covers/a.webp", url: "https://photos.test/gone" },
    { name: "covers/b.webp", url: "https://photos.test/down" },
    { name: "covers/c.webp", url: null },
  ];
  const { zip, added, missing } = await zipPhotos(photos, (done) =>
    progress.push(done),
  );
  expect({ added, missing }).toEqual({ added: 9, missing: 3 });
  expect(progress.at(-1)).toBe(12);

  const reader = new FileReader();
  const bytes = await new Promise<Uint8Array>((resolve) => {
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(zip);
  });
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual(
    photos.slice(0, 9).map((photo) => photo.name),
  );
  expect(new TextDecoder().decode(files["covers/book-3.webp"])).toBe(
    "https://photos.test/3",
  );
});
