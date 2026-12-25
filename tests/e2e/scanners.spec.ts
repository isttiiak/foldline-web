import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { OCR_PATHS, SCAN_ASSETS } from "../../src/features/books/scan/assets";

/*
 * Runs the real OCR and barcode engines in the page, under the site's own CSP.
 * The scanners sit behind sign-in, so the libraries are added to a public page
 * and given the same file locations the app uses.
 */

const modules = path.join(process.cwd(), "node_modules");
const tesseract = path.join(modules, "tesseract.js/dist/tesseract.min.js");
const barcode = path.join(modules, "barcode-detector/dist/iife/ponyfill.js");

/** Collect everything the CSP blocks and every request that leaves the site. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text()))
      problems.push(message.text());
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.hostname !== "localhost")
      problems.push(request.url());
  });
  return problems;
}

test("OCR reads a copyright page using only Foldline's own files", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/offline");
  await page.addScriptTag({ path: tesseract });

  const text = await page.evaluate(async (paths) => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 200;
    const draw = canvas.getContext("2d")!;
    draw.fillStyle = "white";
    draw.fillRect(0, 0, 900, 200);
    draw.fillStyle = "black";
    draw.font = "48px Arial";
    draw.fillText("ISBN 978-0-14-312774-1", 40, 120);
    const { Tesseract } = window as unknown as {
      Tesseract: typeof import("tesseract.js");
    };
    // The app's default language pair, so both data files are exercised.
    const worker = await Tesseract.createWorker("eng+ben", undefined, paths);
    const { data } = await worker.recognize(canvas);
    await worker.terminate();
    return data.text;
  }, OCR_PATHS);

  expect(text.replace(/\D/g, "")).toContain("9780143127741");
  expect(problems).toEqual([]);
});

test("the barcode reader finds an ISBN using only Foldline's own files", async ({
  page,
}) => {
  const problems = watch(page);
  await page.goto("/offline");
  await page.addScriptTag({ path: barcode });

  const codes = await page.evaluate(async (assets) => {
    // EAN-13: a digit's left pattern is odd or even by the first digit; the
    // right pattern is the inverse of the odd one.
    const digits = "9780143127741";
    const odd =
      "0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011".split(
        " ",
      );
    const right = odd.map((bits) =>
      [...bits].map((bit) => (bit === "1" ? "0" : "1")).join(""),
    );
    const even = right.map((bits) => [...bits].reverse().join(""));
    const parity = "OEEOEO"; // for a first digit of 9
    const left = [...digits.slice(1, 7)]
      .map((d, i) => (parity[i] === "O" ? odd : even)[Number(d)])
      .join("");
    const end = [...digits.slice(7)].map((d) => right[Number(d)]).join("");
    const bars = `101${left}01010${end}101`;

    const canvas = document.createElement("canvas");
    canvas.width = bars.length * 4 + 120;
    canvas.height = 240;
    const draw = canvas.getContext("2d")!;
    draw.fillStyle = "white";
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.fillStyle = "black";
    [...bars].forEach((bar, i) => {
      if (bar === "1") draw.fillRect(60 + i * 4, 30, 4, 180);
    });

    const { BarcodeDetectionAPI } = window as unknown as {
      BarcodeDetectionAPI: typeof import("barcode-detector/ponyfill");
    };
    BarcodeDetectionAPI.prepareZXingModule({
      overrides: { locateFile: (file: string) => `${assets}/${file}` },
    });
    const detector = new BarcodeDetectionAPI.BarcodeDetector({
      formats: ["ean_13"],
    });
    return (await detector.detect(canvas)).map((code) => code.rawValue);
  }, SCAN_ASSETS);

  expect(codes).toEqual(["9780143127741"]);
  expect(problems).toEqual([]);
});
