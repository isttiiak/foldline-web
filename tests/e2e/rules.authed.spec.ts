import { expect, type Page, test } from "@playwright/test";

import { signInAsNewUser } from "./auth-file";

// Quiet rules: they act when their "When" happens, and never overrule the reader.
test.describe.configure({ timeout: 300_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 45_000 };

async function addBook(page: Page, title: string) {
  await page.goto("/app/add");
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Pages", { exact: true }).fill("120");
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByRole("heading", { name: `"${title}" is on your shelf` }),
  ).toBeVisible(SAVE);
}

/** A manual shelf, and a rule that puts books there when they reach a state. */
async function addShelfAndRule(page: Page, shelf: string, state: string) {
  await page.goto("/app/shelves");
  const name = page.getByLabel("Name", { exact: true });
  const open = page.getByRole("button", { name: "New shelf" });
  // The form is open on its own only while there are no shelves yet.
  await expect(name.or(open)).toBeVisible(SAVE);
  await expect(async () => {
    if (await open.isVisible()) await open.click();
    await expect(name).toBeVisible({ timeout: 2_000 });
  }).toPass(SAVE);
  await name.fill(shelf);
  await page.getByRole("button", { name: "Make shelf" }).click();
  await expect(shelfLink(page, shelf)).toBeVisible(SAVE);
  const rules = page.getByRole("region", { name: "Quiet rules" });
  await rules.getByRole("button", { name: "Add rule" }).click();
  await rules.getByLabel("Rule name").fill(`Fill ${shelf}`);
  await rules.getByLabel("State (optional)").selectOption(state);
  await rules
    .getByLabel("Manual shelf", { exact: true })
    .selectOption({ label: shelf });
  await rules.getByRole("button", { name: "Save rule" }).click();
  await expect(rules.getByText(`Fill ${shelf}`)).toBeVisible(SAVE);
}

const shelfLink = (page: Page, shelf: string) =>
  page
    .getByRole("list", { name: "Your shelves" })
    .getByRole("link", { name: shelf });

/** Open a shelf and check which books are on it. */
async function expectOnShelf(page: Page, shelf: string, titles: string[]) {
  await expect(async () => {
    await page.goto("/app/shelves");
    await shelfLink(page, shelf).click();
    await expect(page).toHaveURL(/shelf=/);
    const books = page.getByRole("list", { name: "Your books" });
    if (titles.length === 0) {
      await expect(
        page.getByRole("heading", { level: 1, name: "Your library" }),
      ).toBeVisible();
      await expect(books).toHaveCount(0);
    } else {
      await expect(books.getByRole("listitem")).toHaveCount(titles.length);
      for (const title of titles)
        await expect(books.getByText(title).first()).toBeVisible();
    }
  }).toPass(SAVE);
}

test("a bulk change sets off rules, and one undo takes both back", async ({
  page,
}) => {
  await signInAsNewUser(page);
  const titles = [`Rule one ${Date.now()}`, `Rule two ${Date.now()}`];
  for (const title of titles) await addBook(page, title);
  await addShelfAndRule(page, "Done", "finished");

  // Without the rule's change nothing is on the shelf, and running now has nothing to do.
  const rules = page.getByRole("region", { name: "Quiet rules" });
  await rules.getByRole("button", { name: "Run rules now" }).click();
  await expect(
    rules.getByText("Everything already matches your rules."),
  ).toBeVisible(SAVE);

  const finishBoth = async () => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Select books" }).click();
    for (const title of titles)
      await page.getByRole("button", { name: title }).click();
    await page
      .getByRole("toolbar", { name: "Change the chosen books" })
      .getByLabel("Move to")
      .selectOption("finished");
    await expect(page.getByText("Moved 2 books")).toBeVisible(SAVE);
  };
  await finishBoth();
  await page.getByRole("button", { name: "Undo", disabled: false }).click();
  await expect(page.getByText("Put back as it was.")).toBeVisible(SAVE);
  await expectOnShelf(page, "Done", []);

  await finishBoth();
  await expectOnShelf(page, "Done", titles);
});

test("progress on a planned book sets off its rule; run now asks and can be undone", async ({
  page,
}) => {
  await signInAsNewUser(page);
  const title = `Started ${Date.now()}`;
  await addBook(page, title);
  await addShelfAndRule(page, "Now", "reading");

  await page.goto("/app");
  await page
    .getByRole("list", { name: "Your books" })
    .getByRole("link")
    .filter({ hasText: title })
    .click();
  await page.getByRole("button", { name: "Log progress" }).click();
  await page.getByLabel("Page", { exact: true }).fill("10");
  await page.getByRole("button", { name: "Log it" }).click();
  await expect(page.getByText("Page 10 of 120")).toBeVisible(SAVE);
  await expectOnShelf(page, "Now", [title]);

  // A second shelf and rule, made after the fact: only "Run rules now" fills it.
  await addShelfAndRule(page, "Later", "reading");
  await expectOnShelf(page, "Later", []);
  await page.goto("/app/shelves");
  const rules = page.getByRole("region", { name: "Quiet rules" });
  await rules.getByRole("button", { name: "Run rules now" }).click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("This changes 1 book.", SAVE);
  await ask.getByRole("button", { name: "Run rules" }).click();
  await expect(rules.getByText("Updated 1 book.")).toBeVisible(SAVE);
  await page.getByRole("button", { name: "Undo", disabled: false }).click();
  await expect(page.getByText("Put back as it was.")).toBeVisible(SAVE);
  await expectOnShelf(page, "Later", []);
  await expectOnShelf(page, "Now", [title]);
});
