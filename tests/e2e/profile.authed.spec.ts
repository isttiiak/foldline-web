import { expect, test } from "@playwright/test";

import { signInAsNewUser } from "./auth-file";

test("the profile opens from the reader's name and is private", async ({
  page,
}) => {
  await page.goto("/app");
  await page
    .getByRole("complementary")
    .getByRole("link", { name: /@foldline\.test/ })
    .click();
  await expect(page).toHaveURL(/\/app\/profile$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Your profile" }),
  ).toBeVisible();
  await expect(page.getByText("Foldline has no public profiles")).toBeVisible();
  await expect(
    page.getByRole("main").getByText(/@foldline\.test/),
  ).toBeVisible();
});

test.describe("profile edits", () => {
  // Keep profile mutations (name, preferred formats) off the shared test user.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("details can be edited and stay after a reload", async ({ page }) => {
    await signInAsNewUser(page);
    await page.goto("/app/profile");
    const card = page.getByRole("region").filter({
      has: page.getByRole("button", { name: /Edit profile|Save changes/ }),
    });
    await expect(async () => {
      await page.getByRole("button", { name: "Edit profile" }).click();
      await expect(card.getByLabel("Name")).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });

    // Cancel leaves everything as it was.
    await card.getByLabel("Name").fill("Not this");
    await card.getByRole("button", { name: "Cancel" }).click();
    await expect(
      page.getByRole("button", { name: "Edit profile" }),
    ).toBeFocused();
    await expect(page.getByText("Not this")).toHaveCount(0);

    await page.getByRole("button", { name: "Edit profile" }).click();
    await card.getByLabel("Name").fill("Test Reader");
    await card
      .getByLabel("About you as a reader")
      .fill("Poetry before bed, history on weekends.");
    await card.getByText("Audiobook", { exact: true }).click();
    const genre = card.getByLabel("Genres you love");
    await genre.fill("Magical realism");
    await genre.press("Enter");
    await card.getByRole("button", { name: "Save changes" }).click();
    // The same card shows the new details, and the form is gone.
    await expect(page.getByText("Saved. Lovely.")).toBeVisible();
    await expect(card.getByLabel("Name")).toHaveCount(0);

    await page.reload();
    const hero = page.getByRole("region", { name: "Test Reader" });
    await expect(
      hero.getByRole("heading", { name: "Test Reader" }),
    ).toBeVisible();
    await expect(
      hero.getByText("Poetry before bed, history on weekends."),
    ).toBeVisible();
    await expect(hero.getByText("Magical realism")).toBeVisible();
    await expect(hero.getByText("Audiobook")).toBeVisible();
    // The sidebar shows the new name too.
    await expect(
      page
        .getByRole("complementary")
        .getByRole("link", { name: /Test Reader/ }),
    ).toBeVisible();
  });
});

test("the profile needs a signed-in user", async ({ browser }) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.goto("/app/profile");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fprofile$/);
  await context.close();
});

test("on a short screen the whole menu can be reached", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto("/app");
  const signOut = page.getByRole("button", { name: "Sign out" });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport();
  const inside = await signOut.evaluate((button) => {
    const side = button.closest("aside")!.getBoundingClientRect();
    return button.getBoundingClientRect().bottom <= side.bottom;
  });
  expect(inside).toBe(true);
});
