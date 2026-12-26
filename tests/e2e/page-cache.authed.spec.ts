import { expect, test } from "@playwright/test";

import { signInAsNewUser } from "./auth-file";

// Pages just seen are kept for a moment. That may never hide a change, or outlive a sign-out.
test.describe.configure({ timeout: 180_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 45_000 };

test("a change shows after going back, and nothing is left after signing out", async ({
  page,
}) => {
  await signInAsNewUser(page);
  const title = `Kept page ${Date.now()}`;
  await page.goto("/app/add");
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByRole("heading", { name: `"${title}" is on your shelf` }),
  ).toBeVisible(SAVE);

  await page.goto("/app");
  await expect(page.getByRole("radio", { name: /Reading 0/ })).toBeVisible();
  await page
    .getByRole("list", { name: "Your books" })
    .getByRole("link")
    .filter({ hasText: title })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible(SAVE);
  await page
    .locator("label", { hasText: /^Reading$/ })
    .first()
    .click();
  await expect(page.getByRole("radio", { name: "Reading" })).toBeChecked(SAVE);
  await page
    .getByRole("main")
    .getByRole("link", { name: "Your library" })
    .click();
  await expect(page.getByRole("radio", { name: /Reading 1/ })).toBeVisible(
    SAVE,
  );

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).not.toHaveURL(/\/app/, SAVE);
  await page.goBack();
  await expect(page).toHaveURL(/\/login/, SAVE);
  await expect(page.getByText(title)).toHaveCount(0);
});
