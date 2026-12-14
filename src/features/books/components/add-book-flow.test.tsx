import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { renderWithIntl } from "@/test/render";

import { AddBookFlow } from "./add-book-flow";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../server/actions", () => ({
  addBookAction: vi.fn(),
}));
vi.mock("../server/detail-actions", () => ({
  enrichEditionBackgroundAction: vi.fn().mockResolvedValue({ changed: false }),
}));
vi.mock("../metadata-client", () => ({
  lookupIsbn: vi.fn().mockResolvedValue(null),
  searchBooks: vi.fn().mockResolvedValue([]),
  MetadataError: class extends Error {
    reason = "network";
  },
}));

function renderFlow(shared?: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderWithIntl(
    <QueryClientProvider client={client}>
      <AddBookFlow shared={shared} />
    </QueryClientProvider>,
  );
}

describe("AddBookFlow", () => {
  test("preserves the search query when switching to Add by hand and clicking Back", async () => {
    renderFlow();

    const searchBox = screen.getByLabelText("Find your book");
    fireEvent.change(searchBox, { target: { value: "Pather Panchali" } });

    fireEvent.click(screen.getByRole("button", { name: "Add it by hand" }));

    expect(await screen.findByLabelText("Title")).toHaveValue(
      "Pather Panchali",
    );

    fireEvent.click(screen.getByRole("button", { name: "Back to search" }));

    expect(await screen.findByLabelText("Find your book")).toHaveValue(
      "Pather Panchali",
    );
  });

  test("prefills ISBN instead of title when the query is an ISBN", async () => {
    renderFlow();

    const searchBox = screen.getByLabelText("Find your book");
    fireEvent.change(searchBox, { target: { value: "9780140268867" } });

    fireEvent.click(screen.getByRole("button", { name: "Add it by hand" }));

    expect(await screen.findByLabelText("Title")).toHaveValue("");
    expect(screen.getByLabelText(/^ISBN/)).toHaveValue("9780140268867");
  });
});
