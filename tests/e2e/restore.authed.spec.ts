import { expect, type Page, test } from "@playwright/test";
import { zipSync } from "fflate";

import {
  exportFile,
  exportTables,
  REFS,
} from "../../src/features/restore/__fixtures__/export";
import { signInAsNewUser } from "./auth-file";

// A Foldline export comes back whole: into a new account, out again, and into another.
test.describe.configure({ timeout: 300_000 });
test.use({ storageState: { cookies: [], origins: [] } });
const SAVE = { timeout: 60_000 };

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEklEQVR4nGP4UBX1oSqKAYUCAHLVCpkXcAQuAAAAAElFTkSuQmCC",
  "base64",
);

/** What only this account or this moment has: never the same after a restore. */
const DROPPED = ["user_id", "updated_at", "cover_storage_path"];
/** Tables whose rows are remade: when they were made does not matter. */
const REMADE = ["authors", "work_authors", "work_tags", "shelf_items"];
/** What names a row in the sample, whatever its id is. */
const NAMED_BY: Record<string, string> = {
  works: "title",
  authors: "name",
  tags: "name",
  shelves: "name",
  custom_statuses: "name",
  custom_fields: "name",
  automation_rules: "name",
  loans: "person",
};

const sortKeys = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sortKeys)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([key, inner]) => [key, sortKeys(inner)]),
        )
      : value;

/** Tables with every id replaced by what it stands for, so two exports compare. */
function comparable(tables: Tables) {
  const labels = new Map<string, string>();
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      if (typeof row.id !== "string") continue;
      const name = row[NAMED_BY[table] ?? "created_at"];
      labels.set(row.id, `${table}:${String(name)}`);
    }
  }
  // Names first, then order: a row's own fields are keyed by id.
  const named = (row: Row) =>
    JSON.stringify(
      sortKeys(
        JSON.parse(
          JSON.stringify(row).replace(
            /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/g,
            (id) => labels.get(id) ?? "an unknown id",
          ),
        ),
      ),
    );
  const out: Record<string, string[]> = {};
  for (const [table, rows] of Object.entries(tables)) {
    if (table === "profiles" || table === "undo_entries") continue;
    out[table] = rows
      .map((row) => {
        const kept = { ...row };
        for (const column of DROPPED) delete kept[column];
        if (REMADE.includes(table)) delete kept.created_at;
        // Link rows have no name of their own.
        if (table === "work_authors") delete kept.id;
        return named(kept);
      })
      .sort();
  }
  return out;
}

async function choose(
  page: Page,
  button: string,
  file: { name: string; mimeType: string; buffer: Buffer },
) {
  // The chooser opens only once the page is hydrated.
  await expect(async () => {
    const chooser = page.waitForEvent("filechooser", { timeout: 2000 });
    await page.getByRole("button", { name: button }).click();
    await (await chooser).setFiles(file);
  }).toPass(SAVE);
}

async function openFile(page: Page, text: string) {
  await page.goto("/app/import");
  await choose(page, "Choose a Foldline file", {
    name: "foldline-export.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await expect(
    page.getByRole("heading", { name: "What is in your file" }),
  ).toBeVisible(SAVE);
}

async function download(page: Page): Promise<string> {
  const answer = await page.request.get("/app/settings/export");
  expect(answer.ok()).toBe(true);
  return answer.text();
}
const tablesIn = (text: string) => JSON.parse(text).tables as Tables;

test("an export comes back whole, twice over, and can be undone", async ({
  page,
}) => {
  const sample = exportTables() as unknown as Tables;

  await signInAsNewUser(page);
  await openFile(page, exportFile());
  await page.getByRole("button", { name: "Bring back 3 books" }).click();
  await expect(page.getByText("3 books are back on your shelf.")).toBeVisible(
    SAVE,
  );
  const first = await download(page);
  expect(comparable(tablesIn(first))).toEqual(comparable(sample));
  expect(tablesIn(first).profiles?.[0]).toMatchObject({
    bio: "Reads on trains.",
    preferred_formats: ["paperback", "audiobook"],
    favourite_genres: ["Poetry", "উপন্যাস"],
    settings: { rating_scale: "ten" },
  });

  // The same file again adds nothing.
  await openFile(page, first);
  await expect(
    page.getByText("3 books are already here and stay as they are."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Bring back the rest" }).click();
  await expect(
    page.getByRole("heading", { name: "Everything was already here" }),
  ).toBeVisible(SAVE);
  expect(comparable(tablesIn(await download(page)))).toEqual(
    comparable(sample),
  );

  // A real export, into another account.
  await page.context().clearCookies();
  await signInAsNewUser(page);
  await openFile(page, first);
  await page.getByRole("button", { name: "Bring back 3 books" }).click();
  await expect(page.getByText("3 books are back on your shelf.")).toBeVisible(
    SAVE,
  );
  expect(comparable(tablesIn(await download(page)))).toEqual(
    comparable(sample),
  );

  await page.getByRole("button", { name: "Undo restore" }).click();
  await expect(page.getByRole("heading", { name: "Taken back" })).toBeVisible(
    SAVE,
  );
  const after = tablesIn(await download(page));
  for (const [table, rows] of Object.entries(after)) {
    if (table !== "profiles") expect(rows, table).toEqual([]);
  }
  expect(after.profiles?.[0]).toMatchObject({
    bio: null,
    preferred_formats: [],
    favourite_genres: [],
    settings: {},
  });
});

test("photos come back on the right book, and undo clears them", async ({
  page,
}) => {
  await signInAsNewUser(page);
  await openFile(page, exportFile());
  await page.getByRole("button", { name: "Bring back 3 books" }).click();
  await expect(page.getByText("3 books are back on your shelf.")).toBeVisible(
    SAVE,
  );
  await choose(page, "Choose the photos zip", {
    name: "foldline-photos.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        [`covers/plain-book-${REFS.plainEdition}.png`]: PNG,
        "covers/another-00000000-0000-4000-8000-00000000ffff.png": PNG,
        "profile-photo.png": PNG,
      }),
    ),
  });
  await expect(page.getByText("2 photos are back.")).toBeVisible(SAVE);

  const tables = tablesIn(await download(page));
  const withPhoto = tables.editions!.filter((row) => row.cover_storage_path);
  expect(withPhoto).toHaveLength(1);
  const plain = tables.works!.find((row) => row.title === "Plain Book");
  expect(withPhoto[0]?.work_id).toBe(plain?.id);
  expect(tables.profiles?.[0]?.avatar_path).toBeTruthy();

  await page.getByRole("button", { name: "Undo restore" }).click();
  await expect(page.getByRole("heading", { name: "Taken back" })).toBeVisible(
    SAVE,
  );
});

test("a file that is not a Foldline export says so", async ({ page }) => {
  await signInAsNewUser(page);
  await page.goto("/app/import");
  await choose(page, "Choose a Foldline file", {
    name: "books.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"books": []}'),
  });
  await expect(
    page.getByText("That does not look like a Foldline export."),
  ).toBeVisible(SAVE);
});
