import { expect, type Page, test } from "@playwright/test";

// The catalogue is stood in for here, so these never wait on Open Library.
test.describe.configure({ timeout: 120_000 });
const SAVE = { timeout: 45_000 };

const book = (work: string, title: string) => ({
  provider: "openlibrary",
  providerIds: { openlibrary: { work, edition: work.replace("W", "M") } },
  title,
  subtitle: null,
  authors: ["Sunil Gangopadhyay"],
  description: null,
  publisher: "Ananda",
  publishedDate: "1989",
  firstPublished: 1988,
  pageCount: null,
  language: "bn",
  isbn10: null,
  isbn13: null,
  coverUrl: null,
});

async function standIn(page: Page, title: string) {
  const asked: URLSearchParams[] = [];
  await page.route("**/api/metadata/discover*", async (route) => {
    asked.push(new URL(route.request().url()).searchParams);
    await route.fulfill({
      json: {
        ok: true,
        result: { books: [book("OL99999999991W", title)], next: null },
      },
    });
  });
  return asked;
}

test("Discover shows rows, adds a book in one tap and opens it", async ({
  page,
}) => {
  const title = `Purba-Pashchim ${Date.now()}`;
  await standIn(page, title);
  await page.goto("/app/add");
  await page.getByRole("link", { name: "Discover", exact: true }).click();
  await expect(page).toHaveURL(/tab=discover/, SAVE);
  await expect(
    page.getByRole("heading", { name: "Bengali books", exact: true }),
  ).toBeVisible(SAVE);

  const row = page.getByRole("region", { name: "New books" });
  await expect(row.getByRole("link", { name: title })).toHaveAttribute(
    "href",
    "/app/discover/OL99999999991W?edition=OL99999999991M",
  );
  await row.getByRole("button", { name: `Want to read ${title}` }).click();
  await expect(row.getByText("On your shelf")).toBeVisible(SAVE);
  await row.getByRole("link", { name: new RegExp(`^${title}`) }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible(SAVE);
  // The book's page leads back to what the catalogue says about it.
  await expect(
    page.getByRole("link", { name: "Show details" }),
  ).toHaveAttribute(
    "href",
    "/app/discover/OL99999999991W?edition=OL99999999991M",
  );
});

test("the chosen region is remembered", async ({ page }) => {
  const asked = await standIn(page, "Aparajito");
  await page.goto("/app/add?tab=discover&row=region");
  const picker = page.getByRole("combobox", { name: "Region" });
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST",
    SAVE,
  );
  await expect(async () => {
    await picker.selectOption("IN-WB");
    await expect(
      page.getByRole("heading", { name: "Published in West Bengal" }),
    ).toBeVisible({ timeout: 2_000 });
  }).toPass(SAVE);
  await saved;
  expect(asked.at(-1)?.get("region")).toBe("IN-WB");
  await page.reload();
  await expect(picker).toHaveValue("IN-WB", SAVE);
});

test("an address that is no catalogue book says so kindly", async ({
  page,
}) => {
  await page.goto("/app/discover/not-a-book");
  await expect(
    page.getByText("We could not find this book").first(),
  ).toBeVisible(SAVE);
  await expect(
    page.getByRole("link", { name: "Back to Discover" }),
  ).toBeVisible();
});

test("Discover needs a signed-in user", async ({ browser }) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.goto("/app/discover/OL1W");
  await expect(page).toHaveURL(/\/login\?next=/);
  const response = await page.request.get("/api/metadata/discover?row=bengali");
  expect(response.status()).toBe(401);
  await context.close();
});
