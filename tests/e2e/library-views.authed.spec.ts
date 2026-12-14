import { expect, type Page, test } from "@playwright/test";

import { signInAsNewUser } from "./auth-file";

// Three books added by hand for a reader of their own, so the filters have
// something to tell apart. Every save is a round trip to the dev project.
test.describe.configure({ timeout: 240_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 45_000 };

async function addByHand(
  page: Page,
  book: { title: string; author: string; state: string; pages?: string },
) {
  await page.goto("/app/add");
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await page.getByLabel("Title", { exact: true }).fill(book.title);
  const authors = page.getByLabel("Authors", { exact: true });
  await authors.fill(book.author);
  await authors.press("Enter");
  if (book.pages) {
    await page.getByLabel("Pages", { exact: true }).fill(book.pages);
  }
  await page
    .locator("label", { hasText: new RegExp(`^${book.state}$`) })
    .first()
    .click();
  await page.getByRole("button", { name: "Add to my shelf" }).click();
  await expect(
    page.getByRole("heading", { name: `"${book.title}" is on your shelf` }),
  ).toBeVisible(SAVE);
}

test("search, filter and sort the library, all kept in the URL", async ({
  page,
}) => {
  await signInAsNewUser(page);
  await addByHand(page, {
    title: "Zebra Crossing",
    author: "Ada Quill",
    state: "Reading",
  });
  await addByHand(page, {
    title: "Apple Orchard",
    author: "Bram Stone",
    state: "Want to read",
  });
  await addByHand(page, {
    title: "Mango Season",
    author: "Cleo Reed",
    state: "Reading",
  });

  await page.goto("/app");
  const shelf = page.getByRole("list", { name: "Your books" });
  const titles = shelf.locator("li span.font-medium.leading-snug");
  await expect(titles).toHaveText([
    "Mango Season",
    "Apple Orchard",
    "Zebra Crossing",
  ]);
  await expect(page.getByText("3 books", { exact: true })).toBeVisible();

  // State chips show a count each and keep it in the URL.
  await page.getByText("Reading 2", { exact: true }).click();
  await expect(page).toHaveURL(/state=reading/);
  await expect(titles).toHaveText(["Mango Season", "Zebra Crossing"]);

  // Sorting is part of the URL too.
  await page.getByLabel("Sort by").selectOption("title");
  await expect(page).toHaveURL(/sort=title/);
  await expect(titles).toHaveText(["Mango Season", "Zebra Crossing"]);
  await page.getByText(/^All \d/).click();
  await expect(titles).toHaveText([
    "Apple Orchard",
    "Mango Season",
    "Zebra Crossing",
  ]);

  // Search finds a title, and an author, and says so kindly when nothing fits.
  const search = page.getByLabel("Search your library");
  await search.fill("orchard");
  await expect(page).toHaveURL(/q=orchard/);
  await expect(titles).toHaveText(["Apple Orchard"]);
  await search.fill("reed");
  await expect(titles).toHaveText(["Mango Season"]);
  await search.fill("nothing like this");
  await expect(
    page.getByRole("heading", { name: "Nothing matches that" }),
  ).toBeVisible();
  await search.press("Escape");
  await expect(titles).toHaveCount(3);
  await expect(page).not.toHaveURL(/q=/);

  // A link to a view opens that view.
  await page.goto("/app?state=planned&sort=bogus");
  await expect(titles).toHaveText(["Apple Orchard"]);
});

test("quick log progress on shelf, Grid/List toggle persistence, and clickable series filter", async ({
  page,
}) => {
  await signInAsNewUser(page);
  await addByHand(page, {
    title: "The Farthest Shore",
    author: "Ursula K. Le Guin",
    state: "Want to read",
  });
  await addByHand(page, {
    title: "A Wizard of Earthsea",
    author: "Ursula K. Le Guin",
    state: "Reading",
    pages: "200",
  });
  await addByHand(page, {
    title: "The Tombs of Atuan",
    author: "Ursula K. Le Guin",
    state: "Finished",
  });

  // Set series name and positions in out-of-order sequence to verify series_position sorting.
  const positions: Record<string, string> = {
    "The Farthest Shore": "3",
    "A Wizard of Earthsea": "1",
    "The Tombs of Atuan": "2",
  };
  for (const [title, position] of Object.entries(positions)) {
    await page.goto("/app");
    await page
      .getByRole("list", { name: "Your books" })
      .getByRole("link")
      .filter({ hasText: title })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: title }),
    ).toBeVisible(SAVE);
    await page.getByRole("button", { name: "Edit details" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Series", { exact: true }).fill("Earthsea");
    await sheet.getByLabel("Number", { exact: true }).fill(position);
    await sheet.getByRole("button", { name: "Save details" }).click();
    await expect(sheet).toBeHidden(SAVE);
  }

  // Clickable series link on /app/books/[id] filters /app by ?series=Earthsea sorted by position.
  await page.getByRole("link", { name: "Earthsea · 2" }).click();
  await expect(page).toHaveURL(/\/app\?series=Earthsea/);
  await expect(page.getByText("Series: Earthsea")).toBeVisible();
  const shelf = page.getByRole("list", { name: "Your books" });
  const titles = shelf.locator("li span.font-medium.leading-snug");
  await expect(titles).toHaveText([
    "A Wizard of Earthsea",
    "The Tombs of Atuan",
    "The Farthest Shore",
  ]);

  // Clear the series filter pill.
  await page
    .getByRole("button", { name: "Clear series filter Earthsea" })
    .click();
  await expect(page).toHaveURL(/\/app$/);

  // Quick + Log progress right from the Reading card on /app.
  await page
    .getByRole("button", { name: "Log progress for A Wizard of Earthsea" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("Logging progress for A Wizard of Earthsea"),
  ).toBeVisible();
  await dialog.getByLabel("Page", { exact: true }).fill("80");
  await dialog.getByRole("button", { name: "Log it" }).click();
  await expect(
    dialog.getByText("Logged. You are 40% of the way through."),
  ).toBeVisible(SAVE);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  // Grid / Compact List view toggle persists across reloads.
  await page.getByRole("button", { name: "Compact list" }).click();
  await expect(
    page.getByRole("button", { name: "Compact list" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(shelf.getByText("40%")).toBeVisible(SAVE);

  await page.reload();
  await expect(
    page.getByRole("button", { name: "Compact list" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("list", { name: "Your books" }).getByText("40%"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Grid view" }).click();
  await expect(page.getByRole("button", { name: "Grid view" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
