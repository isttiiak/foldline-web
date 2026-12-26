import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { renderWithIntl } from "@/test/render";

import type { BookDetail } from "../server/queries";
import { BookHero } from "./book-hero";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../server/detail-actions", () => ({
  updateWorkAction: vi.fn(),
  deleteBookAction: vi.fn(),
}));
vi.mock("@/features/library/server/palette", () => ({
  getPaletteBooks: vi.fn(async () => []),
}));
vi.mock("@/features/merge/server/actions", () => ({
  mergeWorksAction: vi.fn(),
}));
vi.mock("@/features/undo/server/actions", () => ({
  undoAction: vi.fn(),
}));
vi.mock("@/features/progress/server/actions", () => ({
  logProgressAction: vi.fn(),
  deleteProgressAction: vi.fn(),
}));

const baseBook: BookDetail = {
  id: "work-1",
  title: "The Tombs of Atuan",
  titleRomanized: null,
  subtitle: null,
  description: null,
  seriesName: "Earthsea",
  seriesPosition: 2,
  originalTitle: null,
  originalLanguage: null,
  locks: [],
  authors: ["Ursula K. Le Guin"],
  translators: [],
  editions: [
    {
      id: "ed-1",
      format: "paperback",
      title: null,
      subtitle: null,
      isbn13: null,
      isbn10: null,
      publisher: null,
      editionStatement: null,
      publishedDate: null,
      pageCount: 180,
      durationMinutes: null,
      language: "en",
      boughtFrom: null,
      coverSrc: null,
      cardCoverSrc: null,
      openLibrary: {},
      hasOwnCover: false,
      hasCatalogueCover: false,
      coverDesign: "dusk",
      designChosen: false,
      locks: [],
    },
  ],
  reads: [],
};

function renderHero(
  book: BookDetail = baseBook,
  state: "reading" | null = "reading",
  fraction: number | null = 0.5,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderWithIntl(
    <QueryClientProvider client={client}>
      <BookHero
        book={book}
        edition={book.editions[0]!}
        state={state}
        fraction={fraction}
      />
    </QueryClientProvider>,
  );
}

describe("BookHero", () => {
  test("renders a clickable series link to /app?series=...", () => {
    renderHero();

    const seriesLink = screen.getByRole("link", { name: "Earthsea · 2" });
    expect(seriesLink).toHaveAttribute("href", "/app?series=Earthsea");
  });

  test("renders series link without position when seriesPosition is null", () => {
    renderHero({ ...baseBook, seriesPosition: null }, null, null);

    const seriesLink = screen.getByRole("link", { name: "Earthsea" });
    expect(seriesLink).toHaveAttribute("href", "/app?series=Earthsea");
  });
});
