import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { unzipSync } from "fflate";

import { signInAsNewUser } from "./auth-file";

// "Your photos" in Settings: a zip of the reader's own cover photos, made in the browser.
test.describe.configure({ timeout: 180_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 45_000 };

// A tiny 2x3 PNG: the browser resizes and re-encodes it before upload.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEklEQVR4nGP4UBX1oSqKAYUCAHLVCpkXcAQuAAAAAElFTkSuQmCC",
  "base64",
);

test("own cover photos download as a zip named after their books", async ({
  page,
}) => {
  await signInAsNewUser(page);
  await page.goto("/app/settings");
  const button = page.getByRole("button", { name: "Download photos" });
  await expect(async () => {
    await button.click();
    await expect(
      page.getByText("You have not added any photos of your own yet."),
    ).toBeVisible({ timeout: 5_000 });
  }).toPass(SAVE);

  await page.goto("/app/add");
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Lantern Season");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: PNG });
  await expect(
    page.getByRole("button", { name: "Change cover" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByRole("heading", { name: '"Lantern Season" is on your shelf' }),
  ).toBeVisible(SAVE);

  await page.goto("/app/settings");
  const [download] = await Promise.all([
    page.waitForEvent("download", SAVE),
    button.click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^foldline-photos-\d{4}-\d{2}-\d{2}\.zip$/,
  );
  await expect(page.getByText("1 photo is in your zip.")).toBeVisible();
  const files = unzipSync(await readFile(await download.path()));
  const [name, ...others] = Object.keys(files);
  expect(others).toEqual([]);
  expect(name).toMatch(/^covers\/lantern-season-[0-9a-f-]{36}\.(webp|jpg)$/);
  expect(files[name!]!.length).toBeGreaterThan(0);
});
