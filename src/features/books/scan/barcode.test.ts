import { describe, expect, it } from "vitest";

import { extractIsbnFromBarcodes } from "./barcode";

describe("extractIsbnFromBarcodes", () => {
  it("extracts valid 978/979 EAN-13 book barcodes", () => {
    expect(extractIsbnFromBarcodes(["123456", "9780143127741"])).toBe(
      "9780143127741",
    );
    expect(extractIsbnFromBarcodes(["9798212345678"])).toBeNull();
  });

  it("normalises ISBN-10 strings and ignores non-book barcodes", () => {
    expect(extractIsbnFromBarcodes(["4006381333931", "0143127748"])).toBe(
      "9780143127741",
    );
  });

  it("returns null when no valid ISBN is present", () => {
    expect(extractIsbnFromBarcodes([])).toBeNull();
    expect(extractIsbnFromBarcodes(["not-a-code", "5901234123457"])).toBeNull();
  });
});
