import { expect, test } from "@playwright/test";

// Input is checked before any provider is called, so these never leave the app.

test("an invalid ISBN is refused", async ({ page }) => {
  const response = await page.request.get("/api/metadata/isbn/9780140268868");
  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ ok: false, error: "invalid_input" });
});

test("a search for everything, or in an unknown order, is refused", async ({
  page,
}) => {
  for (const query of ["from=1950&sort=new", "q=odyssey&sort=trending"]) {
    const response = await page.request.get(`/api/metadata/search?${query}`);
    expect(response.status(), query).toBe(400);
  }
});

test("a one-letter search is refused", async ({ page }) => {
  const response = await page.request.get("/api/metadata/search?q=a");
  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ ok: false, error: "invalid_input" });
});
