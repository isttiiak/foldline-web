import { expect, test } from "@playwright/test";

test("home page shows the headline and leads to sign in", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Mark your place, quietly." }),
  ).toBeVisible();

  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Welcome to Foldline" }),
  ).toBeVisible();
});

test("signed-out visitors are sent from /app to the login page", async ({
  page,
}) => {
  await page.goto("/app/anything?x=1");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fanything%3Fx%3D1$/);
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
});

test("login offers Google only and explains paused sign-ups", async ({
  page,
}) => {
  await page.goto("/login?error=notInvited");
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await expect(
    page.getByRole("alert").filter({ hasText: /sign-ups are paused/ }),
  ).toBeVisible();
});

test("the page is dark and uses no pure black background", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  const bg = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor,
  );
  expect(bg).not.toBe("rgb(0, 0, 0)");
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("ambient drift is switched off", async ({ page }) => {
    await page.goto("/");
    const names = await page
      .getByTestId("ambient-glow")
      .locator("div")
      .evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).animationName),
      );
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => n === "none")).toBe(true);
  });
});

test("login explains a rate limit gently", async ({ page }) => {
  await page.goto("/login?error=rateLimited");
  await expect(
    page.getByRole("alert").filter({ hasText: /take a short break/ }),
  ).toBeVisible();
});

test("responses carry security headers and CSP", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=(self)");
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["content-security-policy"]).toContain(
    "https://covers.openlibrary.org",
  );
});

test("the CSP allows no script or data from a CDN", async ({ request }) => {
  const csp = (await request.get("/")).headers()["content-security-policy"];
  expect(csp).not.toMatch(/jsdelivr|projectnaptha|unpkg/);
});

test("an unknown address gets a calm page with a way back", async ({
  page,
}) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle(/Page not found/);
  await page.getByRole("link", { name: "Back to the start" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("covers may load from the catalogues and where they redirect, nowhere else", async ({
  request,
}) => {
  const sources = (policy: string, name: string) =>
    policy
      .split("; ")
      .find((part) => part.startsWith(`${name} `))!
      .split(" ")
      .filter((source) => source.startsWith("https://"))
      // Our own storage: https only when the project is a hosted one.
      .filter((source) => source !== process.env.NEXT_PUBLIC_SUPABASE_URL);
  const covers = [
    "https://covers.openlibrary.org",
    // Open Library sends the browser on to these.
    "https://archive.org",
    "https://*.us.archive.org",
    "https://books.google.com",
    "https://books.googleusercontent.com",
    "https://lh3.googleusercontent.com",
  ];
  const page = (await request.get("/")).headers()["content-security-policy"]!;
  expect(sources(page, "img-src").sort()).toEqual([...covers].sort());
  // The service worker fetches covers itself, so its own policy needs them too.
  const worker = (await request.get("/serwist/sw.js")).headers()[
    "content-security-policy"
  ]!;
  expect(sources(worker, "connect-src")).toEqual(
    expect.arrayContaining(covers),
  );
});
