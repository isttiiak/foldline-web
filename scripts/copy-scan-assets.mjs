/*
 * Copies the files the book scanners load at run time (OCR worker, engine and
 * language data, barcode reader) from node_modules to public/scan, so they come
 * from Foldline's own address and no third party sees a reader scanning a book.
 * Runs before `next dev` and `next build`; the copies are not committed.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "public", "scan");
const modules = path.join(root, "node_modules");

const engines = ["lstm", "simd-lstm", "relaxedsimd-lstm"].map(
  (name) => `tesseract-core-${name}.wasm.js`,
);
const files = [
  path.join(modules, "tesseract.js/dist/worker.min.js"),
  ...engines.map((name) => path.join(modules, "tesseract.js-core", name)),
  ...["eng", "ben"].map((lang) =>
    path.join(
      modules,
      `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
    ),
  ),
  require.resolve("zxing-wasm/reader/zxing_reader.wasm"),
];

mkdirSync(target, { recursive: true });
for (const file of files) {
  const copy = path.join(target, path.basename(file));
  const from = statSync(file);
  if (
    existsSync(copy) &&
    statSync(copy).size === from.size &&
    statSync(copy).mtimeMs >= from.mtimeMs
  ) {
    continue;
  }
  copyFileSync(file, copy);
}
