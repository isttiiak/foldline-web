import { expect, test } from "@playwright/test";

import { signInAsNewUser } from "./auth-file";

test.describe.configure({ timeout: 240_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 45_000 };

test("highlights hub, year-end letter, scanners, photocards and rules work calmly", async ({
  page,
}) => {
  await signInAsNewUser(page);

  const title = `Letter & Card Book ${Date.now()}`;
  await page.goto("/app/add");

  // Barcode scan & copyright OCR triggers are present and open calm dialogs.
  await expect(
    page.getByRole("button", { name: "Scan barcode" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Scan copyright page" }).click();
  await expect(
    page.getByRole("heading", { name: "Scan the copyright page" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // Add a finished book by hand.
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  const authors = page.getByLabel("Authors", { exact: true });
  await authors.fill("Bibhutibhushan Bandyopadhyay");
  await authors.press("Enter");
  await page.getByLabel("Pages", { exact: true }).fill("210");
  await page
    .locator("label", { hasText: /^Finished$/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByRole("heading", { name: `"${title}" is on your shelf` }),
  ).toBeVisible(SAVE);

  // Open the book page, check highlights section (fail-soft) and photocard dialog.
  await page.getByRole("link", { name: "Open book" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible(SAVE);
  await expect(
    page.getByRole("heading", { name: "Highlights & notes" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Share card" }).click();
  await expect(
    page.getByRole("heading", { name: "Shareable book card" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Meadow" }).click();
  const pngDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  const png = await pngDownload;
  expect(png.suggestedFilename()).toMatch(/^foldline-book-.*\.png$/);
  await page.keyboard.press("Escape");

  // Visit Highlights hub.
  await page.goto("/app/highlights");
  await expect(
    page.getByRole("heading", { level: 1, name: "Highlights & notes" }),
  ).toBeVisible(SAVE);

  // Visit Stats -> Year-end letter and download Markdown.
  const year = new Date().getUTCFullYear();
  await page.goto("/app/stats");
  await page.getByRole("link", { name: `${year} reading letter` }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Your ${year} in books` }),
  ).toBeVisible(SAVE);
  await expect(page.getByText(title)).toBeVisible();
  const mdDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Markdown" }).click();
  const md = await mdDownload;
  expect(md.suggestedFilename()).toBe(`foldline-letter-${year}.md`);

  // Visit Shelves -> Quiet rules section renders fail-soft.
  await page.goto("/app/shelves");
  await expect(page.getByRole("heading", { name: "Quiet rules" })).toBeVisible(
    SAVE,
  );
});
