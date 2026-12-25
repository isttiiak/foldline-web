import { expect, test } from "@playwright/test";

import { signInAsNewUser } from "./auth-file";

test.describe.configure({ timeout: 240_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 45_000 };

test("highlights hub, year-end letter, scanners, photocards and rules work end-to-end", async ({
  page,
}) => {
  await signInAsNewUser(page);

  const title = `Letter & Card Book ${Date.now()}`;
  const quote = "আদর্শ মানুষ নিজের পথেই হাঁটে";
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

  // Open the book page and generate a Book Photocard PNG.
  await page.getByRole("link", { name: "Open book" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible(SAVE);

  await page.getByRole("button", { name: "Share card" }).click();
  await expect(
    page.getByRole("heading", { name: "Shareable book card" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Meadow" }).click();
  const bookPngDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  const bookPng = await bookPngDownload;
  expect(bookPng.suggestedFilename()).toMatch(/^foldline-book-.*\.png$/);
  await page.keyboard.press("Escape");

  // Live CRUD on highlights: add, edit, and create a Quote Photocard PNG.
  const highlightsRegion = page.getByRole("region", {
    name: "Highlights & notes",
  });
  await highlightsRegion.getByRole("button", { name: "Add highlight" }).click();
  await highlightsRegion.getByLabel("Quote or passage").fill(quote);
  await highlightsRegion.getByLabel("Personal note").fill("A line to remember");
  await highlightsRegion.getByLabel("Page or location").fill("p. 42");
  const tagBox = highlightsRegion.getByLabel("Tags");
  await tagBox.fill("craft");
  await tagBox.press("Enter");
  await highlightsRegion.getByRole("button", { name: "Favourite" }).click();
  await highlightsRegion
    .getByRole("button", { name: "Save highlight" })
    .click();
  await expect(highlightsRegion.getByText(quote)).toBeVisible(SAVE);
  await expect(highlightsRegion.getByText("A line to remember")).toBeVisible();

  await highlightsRegion
    .getByRole("button", { name: "Edit highlight" })
    .click();
  await highlightsRegion
    .getByLabel("Personal note")
    .fill("Updated personal note");
  await highlightsRegion.getByRole("button", { name: "Save changes" }).click();
  await expect(highlightsRegion.getByText("Updated personal note")).toBeVisible(
    SAVE,
  );

  await highlightsRegion
    .getByRole("button", { name: "Create quote card" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Shareable quote card" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ember" }).click();
  const quotePngDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  const quotePng = await quotePngDownload;
  expect(quotePng.suggestedFilename()).toMatch(/^foldline-quote-.*\.png$/);
  await page.keyboard.press("Escape");

  // Visit Highlights hub: verify Bengali-aware phonetic search and favourite filter.
  await page.goto("/app/highlights");
  await expect(
    page.getByRole("heading", { level: 1, name: "Highlights & notes" }),
  ).toBeVisible(SAVE);
  await expect(page.getByText(quote)).toBeVisible();
  await page.getByLabel("Search highlights and notes").fill("adarsha");
  await expect(page.getByText(quote)).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.getByRole("button", { name: "Favourites", exact: true }).click();
  await expect(page.getByText(quote)).toBeVisible();

  // Visit Stats -> Year-end letter: verify book & highlight appear and download Markdown.
  const year = new Date().getUTCFullYear();
  await page.goto("/app/stats");
  await page.getByRole("link", { name: `${year} reading letter` }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Your ${year} in books` }),
  ).toBeVisible(SAVE);
  await expect(page.getByText(title).first()).toBeVisible();
  await expect(page.getByText(quote)).toBeVisible();
  const mdDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Markdown" }).click();
  const md = await mdDownload;
  expect(md.suggestedFilename()).toBe(`foldline-letter-${year}.md`);

  // Visit Shelves -> create manual shelf, create & run Quiet rule, pause/resume, delete.
  await page.goto("/app/shelves");
  await page.getByLabel("Name", { exact: true }).fill("Kept");
  await page.getByRole("button", { name: "Make shelf" }).click();
  await expect(
    page
      .getByRole("list", { name: "Your shelves" })
      .getByRole("link", { name: "Kept" }),
  ).toBeVisible(SAVE);

  const rulesSection = page.getByRole("region", { name: "Quiet rules" });
  await rulesSection.getByRole("button", { name: "Add rule" }).click();
  await rulesSection.getByLabel("Rule name").fill("Shelve finished books");
  await rulesSection.getByRole("button", { name: "Save rule" }).click();
  await expect(rulesSection.getByText("Shelve finished books")).toBeVisible(
    SAVE,
  );
  await expect(rulesSection.getByText("Active", { exact: true })).toBeVisible();

  await rulesSection.getByRole("button", { name: "Run rules now" }).click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("This changes 1 book.", SAVE);
  await ask.getByRole("button", { name: "Run rules" }).click();
  await expect(rulesSection.getByText("Updated 1 book.")).toBeVisible(SAVE);

  await rulesSection.getByRole("button", { name: "Pause rule" }).click();
  await expect(rulesSection.getByText("Paused", { exact: true })).toBeVisible(
    SAVE,
  );
  await rulesSection.getByRole("button", { name: "Resume rule" }).click();
  await expect(rulesSection.getByText("Active", { exact: true })).toBeVisible(
    SAVE,
  );
  await rulesSection.getByRole("button", { name: "Delete rule" }).click();
  await expect(rulesSection.getByText("Shelve finished books")).toHaveCount(
    0,
    SAVE,
  );

  // Clean up highlight from /app/highlights and confirm empty state.
  await page.goto("/app/highlights");
  await page.getByRole("button", { name: "Delete highlight" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your notebook is quiet" }),
  ).toBeVisible(SAVE);
});
