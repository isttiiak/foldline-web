import { describe, expect, it } from "vitest";

import {
  cardFilename,
  PHOTOCARD_PALETTES,
  PHOTOCARD_STYLES,
  wrapLines,
} from "./styles";

describe("photocard styles", () => {
  it("uses warm Foldline colours without violet or purple", () => {
    for (const id of PHOTOCARD_STYLES) {
      const palette = PHOTOCARD_PALETTES[id];
      const values = Object.values(palette).join(" ").toLowerCase();
      expect(values).not.toMatch(/violet|purple|#8b5cf6|#a855f7|#9333ea/);
    }
  });

  it("wraps long text including Bangla lines and truncates with an ellipsis", () => {
    const lines = wrapLines(
      "আদর্শ হিন্দু হোটেল ছিল হাজারি ঠাকুরের স্বপ্নের গল্প যা আজও পাঠকের মনে লেগে থাকে",
      (s) => s.length * 14,
      180,
      2,
    );
    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith("…")).toBe(true);
  });

  it("builds safe PNG filenames keeping Bangla letters", () => {
    expect(cardFilename("book", "আদর্শ হিন্দু হোটেল")).toBe(
      "foldline-book-আদর্শ-হিন্দু-হোটেল.png",
    );
    expect(cardFilename("quote", "Piranesi: A Novel")).toBe(
      "foldline-quote-piranesi-a-novel.png",
    );
  });
});
