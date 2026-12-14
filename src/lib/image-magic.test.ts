import { describe, expect, test } from "vitest";

import { hasValidImageMagic, matchesImageMagic } from "./image-magic";

const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56,
  0x50,
]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);

describe("matchesImageMagic", () => {
  test("accepts matching magic bytes for WebP, JPEG and PNG", () => {
    expect(matchesImageMagic(WEBP_BYTES, "image/webp")).toBe(true);
    expect(matchesImageMagic(JPEG_BYTES, "image/jpeg")).toBe(true);
    expect(matchesImageMagic(PNG_BYTES, "image/png")).toBe(true);
  });

  test("rejects mismatched, truncated, non-WebP RIFF and unsupported files", () => {
    const wav = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
    ]);
    const svg = new TextEncoder().encode(
      "<svg xmlns='http://www.w3.org/2000/svg'/>",
    );

    expect(matchesImageMagic(PNG_BYTES, "image/jpeg")).toBe(false);
    expect(matchesImageMagic(JPEG_BYTES, "image/png")).toBe(false);
    expect(matchesImageMagic(WEBP_BYTES, "image/png")).toBe(false);
    expect(matchesImageMagic(wav, "image/webp")).toBe(false);
    expect(matchesImageMagic(WEBP_BYTES.slice(0, 11), "image/webp")).toBe(
      false,
    );
    expect(matchesImageMagic(PNG_BYTES.slice(0, 4), "image/png")).toBe(false);
    expect(matchesImageMagic(JPEG_BYTES.slice(0, 2), "image/jpeg")).toBe(false);
    expect(matchesImageMagic(svg, "image/png")).toBe(false);
    expect(matchesImageMagic(svg, "image/svg+xml")).toBe(false);
    expect(matchesImageMagic(new Uint8Array(), "image/jpeg")).toBe(false);
  });
});

describe("hasValidImageMagic", () => {
  test("validates File slices against the declared MIME type", async () => {
    const valid = new File([WEBP_BYTES], "cover.webp", { type: "image/webp" });
    const spoofed = new File(["<script>alert(1)</script>"], "evil.png", {
      type: "image/png",
    });

    await expect(hasValidImageMagic(valid)).resolves.toBe(true);
    await expect(hasValidImageMagic(spoofed)).resolves.toBe(false);
  });
});
