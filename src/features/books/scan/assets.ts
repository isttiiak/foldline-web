/**
 * Where the scanners load their files from: Foldline's own address, never a
 * CDN. `scripts/copy-scan-assets.mjs` puts them in `public/scan`.
 */
export const SCAN_ASSETS = "/scan";

/** Tesseract.js paths. No blob worker: its relative imports would not resolve. */
export const OCR_PATHS = {
  workerPath: `${SCAN_ASSETS}/worker.min.js`,
  corePath: SCAN_ASSETS,
  langPath: SCAN_ASSETS,
  workerBlobURL: false,
} as const;
