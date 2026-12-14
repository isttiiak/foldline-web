import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { coverFile } = await import("./covers");

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
]);

describe("coverFile", () => {
  test("accepts a cover photo whose magic bytes match its MIME type", async () => {
    const formData = new FormData();
    const valid = new File([PNG_BYTES], "cover.png", { type: "image/png" });
    formData.set("cover", valid);

    const result = await coverFile(formData);
    expect(result).toBeInstanceOf(File);
  });

  test("rejects a cover photo with spoofed MIME type", async () => {
    const formData = new FormData();
    const spoofed = new File(["<html>evil</html>"], "cover.png", {
      type: "image/png",
    });
    formData.set("cover", spoofed);

    await expect(coverFile(formData)).resolves.toBe("invalid");
  });
});
