import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { BookCandidate } from "@/features/metadata/types";
import { bookKey } from "@/features/merge/duplicates";
import { renderWithIntl } from "@/test/render";

import { searchBooks } from "../metadata-client";
import { addBookAction } from "../server/actions";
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

const searchMock = vi.mocked(searchBooks);
const addBookMock = vi.mocked(addBookAction);

const earthsea: BookCandidate = {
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
};

const piranesi: BookCandidate = {
  provider: "googlebooks",
  providerIds: { googlebooks: { volume: "piranesi-1" } },
  title: "Piranesi",
  subtitle: null,
  authors: ["Susanna Clarke"],
  description: null,
  publisher: "Bloomsbury",
  publishedDate: "2020",
  pageCount: 245,
  language: "en",
  isbn10: null,
  isbn13: "9781635575637",
  coverUrl: null,
};

function renderFlow(props?: React.ComponentProps<typeof AddBookFlow>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderWithIntl(
    <QueryClientProvider client={client}>
      <AddBookFlow {...props} />
    </QueryClientProvider>,
  );
}

describe("AddBookFlow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchMock.mockResolvedValue([]);
  });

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

  test("defaults the edition format on the full form to preferred defaultFormat", async () => {
    renderFlow({ defaultFormat: "audiobook" });

    fireEvent.click(screen.getByRole("button", { name: "Add it by hand" }));

    const audioRadio = await screen.findByRole("radio", { name: "Audiobook" });
    expect(audioRadio).toBeChecked();
    expect(screen.getByLabelText("Length in minutes")).toBeInTheDocument();
  });

  test("shows language, page count, publisher, On your shelf badge, Quick add, and Open book link", async () => {
    searchMock.mockResolvedValue([earthsea, piranesi]);
    addBookMock.mockResolvedValue({
      status: "added",
      workId: "work-piranesi-1",
      title: "Piranesi",
      coverSaved: true,
      enrichEditionId: "ed-1",
    });

    renderFlow({
      defaultFormat: "ebook",
      shelfKeys: {
        isbns: [],
        keys: [bookKey("A Wizard of Earthsea", "Ursula K. Le Guin")],
      },
    });

    fireEvent.change(screen.getByLabelText("Find your book"), {
      target: { value: "earthsea" },
    });

    expect(await screen.findByText("Parnassus Press")).toBeInTheDocument();
    expect(screen.getByText(/English · 205 pages/)).toBeInTheDocument();
    expect(screen.getByText("Bloomsbury")).toBeInTheDocument();
    expect(screen.getByText(/English · 245 pages/)).toBeInTheDocument();

    expect(screen.getByText("On your shelf")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Quick add A Wizard of Earthsea",
      }),
    ).not.toBeInTheDocument();

    const quickAdd = screen.getByRole("button", { name: "Quick add Piranesi" });
    fireEvent.click(quickAdd);

    await waitFor(() => expect(addBookMock).toHaveBeenCalledTimes(1));
    const formData = addBookMock.mock.calls[0]![1] as FormData;
    const sent = JSON.parse(String(formData.get("book")));
    expect(sent).toMatchObject({
      title: "Piranesi",
      format: "ebook",
      state: "planned",
      isbn: "9781635575637",
    });

    const openLink = await screen.findByRole("link", { name: "Open book" });
    expect(openLink).toHaveAttribute("href", "/app/books/work-piranesi-1");
    expect(
      screen.getByRole("link", { name: "See your shelf" }),
    ).toHaveAttribute("href", "/app");
    expect(
      screen.getByRole("button", { name: "Add another" }),
    ).toBeInTheDocument();

    // Returning to search marks the newly quick-added book as already on shelf.
    fireEvent.click(screen.getByRole("button", { name: "Add another" }));
    fireEvent.change(await screen.findByLabelText("Find your book"), {
      target: { value: "earthsea" },
    });
    expect(await screen.findAllByText("On your shelf")).toHaveLength(2);
  });

  test("clicking a result card still opens the full review form with defaultFormat", async () => {
    searchMock.mockResolvedValue([piranesi]);
    renderFlow({ defaultFormat: "hardcover" });

    fireEvent.change(screen.getByLabelText("Find your book"), {
      target: { value: "piranesi" },
    });

    const card = await screen.findByRole("button", { name: /^Piranesi/ });
    fireEvent.click(card);

    expect(await screen.findByLabelText("Title")).toHaveValue("Piranesi");
    expect(screen.getByRole("radio", { name: "Hardcover" })).toBeChecked();
  });

  test("shows an error alert when Quick add hits a duplicate or server failure", async () => {
    searchMock.mockResolvedValue([piranesi]);
    addBookMock.mockResolvedValue({
      status: "duplicate",
      title: "Piranesi",
    });

    renderFlow();

    fireEvent.change(screen.getByLabelText("Find your book"), {
      target: { value: "piranesi" },
    });

    fireEvent.click(
      await screen.findByRole("button", { name: "Quick add Piranesi" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      '"Piranesi" is already on your shelf.',
    );
  });
});
