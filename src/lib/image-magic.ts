export const ALLOWED_IMAGE_TYPES = [
  "image/webp",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const;

function matchesAt(
  bytes: Uint8Array,
  offset: number,
  pattern: readonly number[],
): boolean {
  if (bytes.length < offset + pattern.length) return false;
  return pattern.every((byte, index) => bytes[offset + index] === byte);
}

/** Check whether leading magic bytes match the declared image MIME type. */
export function matchesImageMagic(
  bytes: Uint8Array,
  mimeType: string,
): boolean {
  switch (mimeType) {
    case "image/webp":
      return (
        bytes.length >= 12 &&
        matchesAt(bytes, 0, RIFF_MAGIC) &&
        matchesAt(bytes, 8, WEBP_MAGIC)
      );
    case "image/jpeg":
      return matchesAt(bytes, 0, JPEG_MAGIC);
    case "image/png":
      return matchesAt(bytes, 0, PNG_MAGIC);
    default:
      return false;
  }
}

/** Read the first 12 bytes of an uploaded File and check they match `file.type`. */
export async function hasValidImageMagic(file: File): Promise<boolean> {
  if (!ALLOWED_IMAGE_TYPES.some((type) => type === file.type)) return false;
  try {
    const buffer = await file.slice(0, 12).arrayBuffer();
    return matchesImageMagic(new Uint8Array(buffer), file.type);
  } catch {
    return false;
  }
}
