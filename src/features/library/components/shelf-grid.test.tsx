import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { BulkShelf } from "@/features/bulk/components/bulk-shelf";
import { logProgressAction } from "@/features/progress/server/actions";
import { updateReadAction } from "@/features/reads/server/actions";
import { UndoProvider } from "@/features/undo/components/undo-toast";
import { ReaderProvider } from "@/features/offline/components/reader-context";
import { renderWithIntl } from "@/test/render";

import type { ShelfBook } from "../server/queries";
import { SHELF_VIEW_STORAGE_KEY } from "../view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/features/progress/server/actions", () => ({
  logProgressAction: vi.fn().mockResolvedValue({
    status: "logged",
    fraction: 0.5,
    savedAt: 1,
  }),
  deleteProgressAction: vi.fn(),
}));
vi.mock("@/features/reads/server/actions", () => ({
  updateReadAction: vi.fn().mockResolvedValue({
    status: "saved",
    savedAt: Date.now(),
  }),
}));
vi.mock("@/features/bulk/server/actions", () => ({
  bulkDeleteAction: vi.fn(),
  bulkSetStateAction: vi.fn(),
  bulkShelfAction: vi.fn(),
  bulkTagAction: vi.fn(),
}));
vi.mock("@/features/undo/server/actions", () => ({
  undoAction: vi.fn(),
}));

const readingBook: ShelfBook = {
  id: "work-reading",
  title: "A Wizard of Earthsea",
  authors: ["Ursula K. Le Guin"],
  coverSrc: null,
  coverDesign: "dusk",
  state: "reading",
  fraction: 0.4,
  seriesName: "Earthsea",
  seriesPosition: 1,
  readId: "read-1",
  format: "paperback",
  pageCount: 205,
  durationMinutes: null,
  startedOn: "2026-10-01",
  rating: null,
  reflection: null,
  lastProgress: { unit: "pages", value: 82, fraction: 0.4 },
};

const plannedBook: ShelfBook = {
  id: "work-planned",
  title: "Piranesi",
  authors: ["Susanna Clarke"],
  coverSrc: null,
  coverDesign: "ridge",
  state: "planned",
  fraction: null,
  seriesName: null,
  seriesPosition: null,
  readId: "read-2",
  format: "ebook",
  pageCount: 245,
  durationMinutes: null,
  startedOn: null,
  rating: null,
  reflection: null,
  lastProgress: null,
};

function renderShelf(books: ShelfBook[] = [readingBook, plannedBook]) {
  return renderWithIntl(
    <ReaderProvider userId="reader">
      <UndoProvider>
        <BulkShelf books={books} tags={[]} shelves={[]} />
      </UndoProvider>
    </ReaderProvider>,
  );
}

describe("BulkShelf & ShelfGrid", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test("toggles between Grid and Compact List views and persists choice in localStorage", () => {
    const { unmount } = renderShelf();

    const gridBtn = screen.getByRole("button", { name: "Grid view" });
    const listBtn = screen.getByRole("button", { name: "Compact list" });
    expect(gridBtn).toHaveAttribute("aria-pressed", "true");
    expect(listBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("list", { name: "Your books" })).toHaveClass(
      "grid",
    );

    fireEvent.click(listBtn);
    expect(gridBtn).toHaveAttribute("aria-pressed", "false");
    expect(listBtn).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem(SHELF_VIEW_STORAGE_KEY)).toBe("list");
    expect(screen.getByRole("list", { name: "Your books" })).not.toHaveClass(
      "grid",
    );
    expect(screen.getByText("40%")).toBeInTheDocument();

    unmount();
    renderShelf();
    expect(
      screen.getByRole("button", { name: "Compact list" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("list", { name: "Your books" })).not.toHaveClass(
      "grid",
    );
  });

  test("shows quick Log progress trigger only on Reading cards and opens LogProgress dialog", async () => {
    renderShelf();

    const readingTrigger = screen.getByRole("button", {
      name: "Log progress for A Wizard of Earthsea",
    });
    expect(readingTrigger).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Log progress for Piranesi" }),
    ).not.toBeInTheDocument();

    fireEvent.click(readingTrigger);

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Logging progress for A Wizard of Earthsea"),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Page")).toBeInTheDocument();
    expect(within(dialog).getByText("of 205 pages")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("hides quick Log progress trigger while selecting books for bulk edit", () => {
    renderShelf();

    fireEvent.click(screen.getByRole("button", { name: "Select books" }));
    expect(
      screen.queryByRole("button", {
        name: "Log progress for A Wizard of Earthsea",
      }),
    ).not.toBeInTheDocument();
  });

  test("logs progress from the shelf dialog and opens FinishMoment on Mark it finished", async () => {
    vi.mocked(logProgressAction).mockResolvedValueOnce({
      status: "logged",
      fraction: 1,
      savedAt: 2,
    });
    renderShelf();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Log progress for A Wizard of Earthsea",
      }),
    );

    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Page"), {
      target: { value: "205" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Log it" }));

    const markFinished = await within(dialog).findByRole("button", {
      name: "Mark it finished",
    });
    fireEvent.click(markFinished);

    await waitFor(() =>
      expect(updateReadAction).toHaveBeenCalledWith(
        expect.objectContaining({
          readId: "read-1",
          state: "finished",
        }),
      ),
    );
    expect(
      await screen.findByRole("heading", {
        name: "You finished A Wizard of Earthsea",
      }),
    ).toBeInTheDocument();
  });
});
