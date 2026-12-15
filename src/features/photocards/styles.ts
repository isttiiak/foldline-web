export const PHOTOCARD_STYLES = [
  "sunrise",
  "meadow",
  "ember",
  "parchment",
] as const;

export type PhotocardStyleId = (typeof PHOTOCARD_STYLES)[number];

export type PhotocardPalette = {
  id: PhotocardStyleId;
  bgTop: string;
  bgBottom: string;
  surface: string;
  border: string;
  glowA: string;
  glowB: string;
  ink: string;
  muted: string;
  accent: string;
  accentSecondary: string;
  swatch: string;
};

/** Warm Foldline palettes only (amber, coral, rose, teal, lime on charcoal or parchment). */
export const PHOTOCARD_PALETTES: Record<PhotocardStyleId, PhotocardPalette> = {
  sunrise: {
    id: "sunrise",
    bgTop: "#1d1a16",
    bgBottom: "#261f1a",
    surface: "rgba(39, 35, 30, 0.84)",
    border: "rgba(247, 185, 85, 0.25)",
    glowA: "rgba(247, 185, 85, 0.32)",
    glowB: "rgba(232, 87, 122, 0.22)",
    ink: "#f4ece0",
    muted: "#b6a996",
    accent: "#f7b955",
    accentSecondary: "#f07a5a",
    swatch: "linear-gradient(135deg, #f7b955, #f07a5a, #e8577a)",
  },
  meadow: {
    id: "meadow",
    bgTop: "#1a1e1b",
    bgBottom: "#1d2420",
    surface: "rgba(33, 40, 36, 0.84)",
    border: "rgba(60, 198, 168, 0.28)",
    glowA: "rgba(60, 198, 168, 0.28)",
    glowB: "rgba(181, 217, 107, 0.22)",
    ink: "#f4ece0",
    muted: "#b3b8ab",
    accent: "#3cc6a8",
    accentSecondary: "#b5d96b",
    swatch: "linear-gradient(135deg, #3cc6a8, #b5d96b)",
  },
  ember: {
    id: "ember",
    bgTop: "#211917",
    bgBottom: "#2c1e1a",
    surface: "rgba(44, 32, 29, 0.86)",
    border: "rgba(240, 122, 90, 0.28)",
    glowA: "rgba(240, 122, 90, 0.3)",
    glowB: "rgba(247, 185, 85, 0.2)",
    ink: "#f7eee4",
    muted: "#c1aca0",
    accent: "#f07a5a",
    accentSecondary: "#f7b955",
    swatch: "linear-gradient(135deg, #f07a5a, #f7b955)",
  },
  parchment: {
    id: "parchment",
    bgTop: "#f4ece0",
    bgBottom: "#eadcc9",
    surface: "rgba(255, 250, 243, 0.82)",
    border: "rgba(29, 26, 22, 0.14)",
    glowA: "rgba(247, 185, 85, 0.25)",
    glowB: "rgba(60, 198, 168, 0.18)",
    ink: "#1d1a16",
    muted: "#65594c",
    accent: "#d1663b",
    accentSecondary: "#238a73",
    swatch: "linear-gradient(135deg, #f4ece0, #f7b955)",
  },
};

/**
 * Wrap prose into lines that fit within `maxWidth`, respecting explicit line
 * breaks and gracefully truncating the final line if text exceeds `maxLines`.
 */
export function wrapLines(
  text: string,
  measureWidth: (candidate: string) => number,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.trim().split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = words[0]!;
    for (let i = 1; i < words.length; i++) {
      const next = `${current} ${words[i]}`;
      if (measureWidth(next) <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        current = words[i]!;
        if (lines.length === maxLines) break;
      }
    }
    if (lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length === maxLines) break;
  }

  if (lines.length > maxLines) {
    lines.length = maxLines;
  }

  // Add ellipsis if any words were dropped.
  const joinedWords = paragraphs.join(" ").trim().split(/\s+/).filter(Boolean);
  const renderedWords = lines.join(" ").split(/\s+/).filter(Boolean);
  if (
    lines.length === maxLines &&
    renderedWords.length < joinedWords.length &&
    lines[maxLines - 1]
  ) {
    let tail = lines[maxLines - 1]!;
    while (tail.length > 1 && measureWidth(`${tail}…`) > maxWidth) {
      tail = tail.slice(0, -1).trimEnd();
    }
    lines[maxLines - 1] = `${tail}…`;
  }

  return lines;
}

export function cardFilename(prefix: string, title: string): string {
  const clean =
    title
      .normalize("NFC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "book";
  return `foldline-${prefix}-${clean}.png`;
}
