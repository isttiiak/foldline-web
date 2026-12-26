import { zipSync } from "fflate";
import { expect, test } from "vitest";

import { photosIn, sendPhotos } from "./photos";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1]);

test("matches photos to the books that came back, and ignores the rest", async () => {
  const large = new Uint8Array(2 * 1024 * 1024 + 1);
  large.set(JPEG);
  const zip = zipSync({
    [`covers/পথের-পাঁচালী-${A}.jpg`]: JPEG,
    [`covers/not-restored-${B}.jpg`]: JPEG,
    [`covers/not-an-image-${A}.png`]: new Uint8Array([1, 2, 3]),
    [`covers/too-large-${A}.jpeg`]: large,
    [`../${A}.jpg`]: JPEG,
    "profile-photo.jpg": JPEG,
    "readme.txt": JPEG,
  });
  const photos = await photosIn(zip, { [A]: "here" });
  expect(photos?.map((photo) => [photo.editionId, photo.file.type])).toEqual([
    ["here", "image/jpeg"],
    [null, "image/jpeg"],
  ]);
});

test("says when the file is not a zip", async () => {
  expect(await photosIn(new Uint8Array([1, 2, 3]), {})).toBeNull();
});

test("counts what was added and what failed; kept photos are neither", async () => {
  const photos = ["saved", "kept", "failed", "saved", "throw"].map((name) => ({
    editionId: name,
    file: new File([], name),
  }));
  let last = 0;
  const result = await sendPhotos(
    photos,
    async ({ editionId }) => {
      if (editionId === "throw") throw new Error("offline");
      return editionId as "saved" | "kept" | "failed";
    },
    (done) => (last = done),
  );
  expect(result).toEqual({ added: 2, missing: 2 });
  expect(last).toBe(5);
});
