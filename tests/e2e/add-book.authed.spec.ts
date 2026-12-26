import { expect, type Page, test } from "@playwright/test";

import { signInAsNewUser } from "./auth-file";

// These tests add books by hand, so they never wait on the online catalogues.
// Saving runs several writes against the dev project; give it room on a busy
// local dev server.
test.describe.configure({ timeout: 120_000 });
const SAVE = { timeout: 45_000 };

async function openHandForm(page: Page) {
  await page.goto("/app/add");
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
}

async function pick(page: Page, label: string) {
  await page.locator("label", { hasText: new RegExp(`^${label}$`) }).click();
}

test("a Bangla book typed by hand lands on the shelf", async ({ page }) => {
  const title = `পথের পাঁচালী ${Date.now()}`;
  await openHandForm(page);

  await page.getByLabel("Title", { exact: true }).fill(title);
  const authors = page.getByLabel("Authors", { exact: true });
  await authors.fill("বিভূতিভূষণ বন্দ্যোপাধ্যায়");
  await authors.press("Enter");
  await page.getByLabel("Pages", { exact: true }).fill("336");
  await page.getByLabel("Language", { exact: true }).selectOption("bn");
  await pick(page, "Reading");
  await expect(page.getByLabel("Started on", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add to my shelf" }).click();

  await expect(
    page.getByRole("heading", { name: `"${title}" is on your shelf` }),
  ).toBeVisible(SAVE);
  await page.getByRole("link", { name: "See your shelf" }).click();
  await expect(page).toHaveURL(/\/app$/);
  const card = page
    .getByRole("list", { name: "Your books" })
    .getByRole("listitem")
    .filter({ hasText: title });
  await expect(card).toBeVisible();
  await expect(card.getByText("Reading", { exact: true })).toBeVisible();
});

test("a translated Bangla book keeps every detail typed in", async ({
  page,
}) => {
  const title = `দ্য আলকেমিস্ট ${Date.now()}`;
  await openHandForm(page);

  await page.getByLabel("Title", { exact: true }).fill(title);
  await page
    .getByLabel("Title in English letters", { exact: true })
    .fill("The Alchemist (Bangla)");
  const authors = page.getByLabel("Authors", { exact: true });
  await authors.fill("Paulo Coelho");
  await authors.press("Enter");
  const translators = page.getByLabel("Translated by", { exact: true });
  for (const name of ["অনুবাদক এক", "অনুবাদক দুই"]) {
    await translators.fill(name);
    await translators.press("Enter");
  }
  await page.getByLabel("Original title", { exact: true }).fill("O Alquimista");
  await page
    .getByLabel("Original language", { exact: true })
    .selectOption("pt");
  await page.getByLabel("Publisher", { exact: true }).fill("রোদেলা");
  await page.getByLabel("Edition or printing", { exact: true }).fill("৩য় মুদ্রণ");
  await page.getByLabel("Published", { exact: true }).fill("১৯৯৬");
  await page.getByLabel("Pages", { exact: true }).fill("৩২০");
  await page.getByLabel("Language", { exact: true }).selectOption("bn");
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
  await expect(page.getByText("The Alchemist (Bangla)")).toBeVisible();
  await expect(
    page.getByText("Translated by অনুবাদক এক, অনুবাদক দুই"),
  ).toBeVisible();
  await expect(page.getByText("O Alquimista")).toBeVisible();
  await expect(page.getByText("৩য় মুদ্রণ")).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Editions" })
      .getByText("1996", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("320 pages").first()).toBeVisible();
});

test("an own cover photo is stored and shown on the shelf", async ({
  page,
}) => {
  const title = `Cover test ${Date.now()}`;
  await openHandForm(page);
  await page.getByLabel("Title", { exact: true }).fill(title);
  // A tiny 2x3 PNG: the browser resizes and re-encodes it before upload.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEklEQVR4nGP4UBX1oSqKAYUCAHLVCpkXcAQuAAAAAElFTkSuQmCC",
    "base64",
  );
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: png });
  await expect(
    page.getByRole("button", { name: "Change cover" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByRole("heading", { name: `"${title}" is on your shelf` }),
  ).toBeVisible(SAVE);
  await expect(page.getByText("its cover photo was not")).toHaveCount(0);

  await page.goto("/app");
  const card = page
    .getByRole("list", { name: "Your books" })
    .getByRole("listitem")
    .filter({ hasText: title });
  await expect(card.locator("img")).toHaveAttribute(
    "src",
    /\/storage\/v1\/object\/sign\/covers\//,
  );
});

test("the same ISBN cannot be added twice", async ({ page }) => {
  for (const attempt of [1, 2]) {
    await openHandForm(page);
    await page.getByLabel("Title", { exact: true }).fill("The Odyssey (Rieu)");
    await page.getByLabel("ISBN", { exact: true }).fill("978-0-14-044913-6");
    await page.getByRole("button", { name: "Add to my shelf" }).click();
    if (attempt === 1) {
      await expect(
        page.getByRole("heading", { name: /is on your shelf/ }),
      ).toBeVisible(SAVE);
    } else {
      await expect(
        page.getByText('"The Odyssey (Rieu)" is already on your shelf.'),
      ).toBeVisible(SAVE);
    }
  }
});

test("a mistyped ISBN is caught", async ({ page }) => {
  await openHandForm(page);
  await page.getByLabel("Title", { exact: true }).fill("Typo book");
  await page.getByLabel("ISBN", { exact: true }).fill("978-0-14-044913-7");
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByText(
      "That ISBN does not look right. Check the digits or leave it empty.",
    ),
  ).toBeVisible();
});

test("the find box explains ISBN typos and links without an ISBN", async ({
  page,
}) => {
  await page.goto("/app/add");
  const box = page.getByLabel("Find your book");
  await box.fill("978-0-14-044913-7");
  await expect(page.getByText("That ISBN does not look right.")).toBeVisible();
  await box.fill("https://example.org/about");
  await expect(
    page.getByText("We could not find an ISBN in that link."),
  ).toBeVisible();
});

test("filters search without anything in the find box", async ({ page }) => {
  await page.route("**/api/metadata/search*", (route) =>
    route.fulfill({ json: { ok: true, result: [] } }),
  );
  await page.goto("/app/add");
  await expect(async () => {
    await page.getByRole("button", { name: "Filters" }).click();
    await expect(page.getByLabel("Author")).toBeVisible({ timeout: 2_000 });
  }).toPass(SAVE);
  const asked = page.waitForRequest(
    (request) =>
      request.url().includes("/api/metadata/search") &&
      request.url().includes("language=bn"),
  );
  await page.getByLabel("Author").fill("হুমায়ূন আহমেদ");
  await page.getByLabel("Language").selectOption("bn");
  const params = new URL((await asked).url()).searchParams;
  expect(params.get("author")).toBe("হুমায়ূন আহমেদ");
  expect(params.has("q")).toBe(false);
  await expect(page.getByText("No matches with these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("Author")).toHaveValue("");
});

test("adding books needs a signed-in user", async ({ browser }) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.goto("/app/add");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fadd$/);
  await context.close();
});

test.describe("richer search cards, on-shelf badge, quick add, open book, and preferred default format", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("supports smart default format, On your shelf badge, Quick add, and Open book", async ({
    page,
  }) => {
    await signInAsNewUser(page);

    // 1. Set preferred format to Ebook in profile.
    await page.goto("/app/profile");
    await expect(async () => {
      await page.getByRole("button", { name: "Edit profile" }).click();
      await expect(page.getByLabel("Name")).toBeVisible({ timeout: 2_000 });
    }).toPass(SAVE);
    await page.getByText("Ebook", { exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved. Lovely.")).toBeVisible(SAVE);

    // 2. Add one existing book so search shows the calm On your shelf badge.
    await openHandForm(page);
    await expect(page.getByRole("radio", { name: "Ebook" })).toBeChecked();
    await page
      .getByLabel("Title", { exact: true })
      .fill("A Wizard of Earthsea");
    const authors = page.getByLabel("Authors", { exact: true });
    await authors.fill("Ursula K. Le Guin");
    await authors.press("Enter");
    await page.getByLabel("ISBN", { exact: true }).fill("9780547773742");
    await page.getByRole("button", { name: "Add to my shelf" }).click();
    await expect(
      page.getByRole("heading", {
        name: '"A Wizard of Earthsea" is on your shelf',
      }),
    ).toBeVisible(SAVE);

    // 3. Intercept metadata search to verify richer cards, On your shelf badge, Quick add, and Open book.
    await page.route("**/api/metadata/search*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          result: [
            {
              provider: "openlibrary",
              providerIds: { openlibrary: { work: "OL59863W" } },
              title: "A Wizard of Earthsea",
              subtitle: null,
              authors: ["Ursula K. Le Guin"],
              description: null,
              publisher: "Parnassus Press",
              publishedDate: "1968",
              pageCount: 205,
              language: "en",
              isbn10: "0547773749",
              isbn13: "9780547773742",
              coverUrl: null,
            },
            {
              provider: "googlebooks",
              providerIds: { googlebooks: { volume: "piranesi-e2e" } },
              title: "Piranesi",
              subtitle: null,
              authors: ["Susanna Clarke"],
              description: null,
              publisher: "Bloomsbury",
              publishedDate: "2020",
              pageCount: 245,
              language: "en",
              isbn10: null,
              isbn13: "9780000000125",
              coverUrl: null,
            },
          ],
        }),
      });
    });

    await page.goto("/app/add");
    const findBox = page.getByLabel("Find your book", { exact: true });
    await findBox.fill("earthsea");

    await expect(page.getByText("Parnassus Press")).toBeVisible();
    await expect(page.getByText("English · 205 pages")).toBeVisible();
    await expect(page.getByText("Bloomsbury")).toBeVisible();
    await expect(page.getByText("English · 245 pages")).toBeVisible();

    await expect(page.getByText("On your shelf")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Quick add A Wizard of Earthsea" }),
    ).toHaveCount(0);

    // Clicking the card still opens the full review form with the smart default format.
    await page
      .getByRole("button", { name: /A Wizard of Earthsea/ })
      .first()
      .click();
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
      "A Wizard of Earthsea",
    );
    await expect(page.getByRole("radio", { name: "Ebook" })).toBeChecked();
    await page.getByRole("button", { name: "Back to search" }).click();

    // One-tap Quick add adds straight to Planned using the default Ebook format and offers Open book.
    await page.getByRole("button", { name: "Quick add Piranesi" }).click();
    await expect(
      page.getByRole("heading", { name: '"Piranesi" is on your shelf' }),
    ).toBeVisible(SAVE);
    await page.getByRole("link", { name: "Open book" }).click();
    await expect(page).toHaveURL(/\/app\/books\/[0-9a-f-]{36}$/, SAVE);
    await expect(
      page.getByRole("heading", { level: 1, name: "Piranesi" }),
    ).toBeVisible(SAVE);
    await expect(
      page.getByText("Ebook", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText("245 pages").first()).toBeVisible();
  });
});
