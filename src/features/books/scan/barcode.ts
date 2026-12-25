import { toIsbn13 } from "@/features/metadata/isbn";

import { SCAN_ASSETS } from "./assets";

export type DetectedCode = {
  rawValue: string;
};

export type BarcodeDetectorLike = {
  detect(
    image: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
  ): Promise<readonly DetectedCode[]>;
};

type NativeBarcodeDetectorCtor = {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<readonly string[]>;
};

/**
 * Return the first valid ISBN-13 found among detected barcode strings
 * (EAN-13 barcodes on books start with 978 or 979).
 */
export function extractIsbnFromBarcodes(
  rawValues: readonly string[],
): string | null {
  for (const raw of rawValues) {
    const isbn = toIsbn13(raw);
    if (isbn) return isbn;
  }
  return null;
}

/**
 * Create a barcode detector for book EAN-13 barcodes. Prefers the browser's
 * native BarcodeDetector when available and falls back to the in-browser
 * WASM ponyfill loaded on demand.
 */
export async function createIsbnDetector(): Promise<BarcodeDetectorLike> {
  if (typeof window !== "undefined") {
    const native = (
      window as Window & { BarcodeDetector?: NativeBarcodeDetectorCtor }
    ).BarcodeDetector;
    if (native) {
      try {
        const supported = native.getSupportedFormats
          ? await native.getSupportedFormats()
          : ["ean_13"];
        if (supported.includes("ean_13")) {
          return new native({ formats: ["ean_13", "ean_8"] });
        }
      } catch {
        // Fall through to the WASM ponyfill.
      }
    }
  }

  const { BarcodeDetector, prepareZXingModule } =
    await import("barcode-detector/ponyfill");
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith(".wasm") ? `${SCAN_ASSETS}/${path}` : prefix + path,
    },
  });
  return new BarcodeDetector({ formats: ["ean_13", "ean_8"] });
}
