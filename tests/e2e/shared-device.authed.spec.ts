import { expect, test } from "@playwright/test";

import { signInAs, signInAsNewUser } from "./auth-file";

test.describe.configure({ timeout: 180_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 45_000 };

test("progress logged offline waits for its own reader on a shared device", async ({
  page,
  context,
}) => {
  const first = await signInAsNewUser(page);
  const title = `Shared device ${Date.now()}`;
  await page.goto("/app/add");
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Pages", { exact: true }).fill("200");
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByRole("heading", { name: `"${title}" is on your shelf` }),
  ).toBeVisible(SAVE);
  await page.goto("/app");
  await page
    .getByRole("list", { name: "Your books" })
    .getByRole("link")
    .filter({ hasText: title })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible(SAVE);
  const book = page.url();

  await page.getByRole("button", { name: "Log progress" }).click();
  await page.getByLabel("Page", { exact: true }).fill("50");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Log it" }).click();
  await expect(page.getByText("Saved on this device.")).toBeVisible();

  // The session ends without signing out, then someone else signs in.
  await page.goto("about:blank");
  await context.clearCookies();
  await context.setOffline(false);
  await signInAsNewUser(page);
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { level: 1, name: "Your library" }),
  ).toBeVisible(SAVE);
  await expect(page.getByText(/waiting on this device/)).toHaveCount(0);
  await expect(page.getByText(/could not be added/)).toHaveCount(0);
  // The service worker cannot tell readers apart, so the server does.
  const sent = await page.request.post("/api/progress", {
    data: { entries: [{ userId: crypto.randomUUID() }] },
  });
  expect(await sent.json()).toEqual({ ok: true, outcomes: ["kept"] });
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).not.toHaveURL(/\/app/, SAVE);

  // The first reader comes back and nothing was lost.
  await signInAs(page, first);
  await page.goto(book);
  await expect(page.getByText("Page 50 of 200")).toBeVisible(SAVE);
});

test.describe("on a device in Dhaka", () => {
  test.use({ timezoneId: "Asia/Dhaka" });

  test("the device's time zone is offered once", async ({ page }) => {
    await signInAsNewUser(page);
    await page.goto("/app");
    const offer = page.getByRole("heading", { name: "Use Asia/Dhaka time?" });
    await expect(offer).toBeVisible(SAVE);
    await page.getByRole("button", { name: "Use it" }).click();
    await expect(offer).toHaveCount(0, SAVE);

    await page.goto("/app/profile");
    await expect(
      page
        .getByRole("list", { name: "About your account" })
        .getByText("Asia/Dhaka"),
    ).toBeVisible();
  });

  test("keeping UTC is remembered", async ({ page }) => {
    await signInAsNewUser(page);
    await page.goto("/app");
    const offer = page.getByRole("heading", { name: "Use Asia/Dhaka time?" });
    await expect(offer).toBeVisible(SAVE);
    await page.getByRole("button", { name: "Keep UTC" }).click();
    await expect(offer).toHaveCount(0, SAVE);
    await page.reload();
    await expect(
      page.getByRole("heading", { level: 1, name: "Your library" }),
    ).toBeVisible();
    await expect(offer).toHaveCount(0);
  });
});
