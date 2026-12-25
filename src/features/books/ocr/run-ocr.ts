import { OCR_PATHS } from "../scan/assets";

export type OcrLanguage = "eng+ben" | "eng" | "ben";

/**
 * Run Tesseract.js OCR strictly in the browser, loading language data from
 * Foldline itself on demand and terminating the worker as soon as recognition completes.
 */
export async function runCopyrightOcr(
  image: File | Blob,
  language: OcrLanguage = "eng+ben",
  onProgress?: (progress: number) => void,
): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(language, undefined, {
    ...OCR_PATHS,
    logger: (message) => {
      if (
        message.status === "recognizing text" &&
        typeof message.progress === "number"
      ) {
        onProgress?.(Math.round(message.progress * 100));
      }
    },
  });
  try {
    const result = await worker.recognize(image);
    return result.data.text ?? "";
  } finally {
    await worker.terminate().catch(() => {});
  }
}
