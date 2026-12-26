import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { ShelfEntries } from "@/features/books/shelf-match";
import type { BookCandidate } from "@/features/metadata/types";
import { renderWithIntl } from "@/test/render";

const addBookAction = vi.fn();
const saveRegionAction = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("@/features/books/server/actions", () => ({
  addBookAction: (...args: unknown[]) => addBookAction(...args),
}));
vi.mock("@/features/books/server/detail-actions", () => ({
  enrichEditionBackgroundAction: vi.fn(async () => ({ changed: false })),
}));
vi.mock("../server/actions", () => ({
  saveRegionAction: (...args: unknown[]) => saveRegionAction(...args),
}));
vi.mock("motion/react", async (original) => ({
  ...(await original<typeof import("motion/react")>()),
  useInView: () => true,
}));

const { DetailsHero } = await import("./details-hero");
const { DiscoverTab } = await import("./discover-tab");

const book = (n: number, title: string): BookCandidate => ({
  provider: "openlibrary",
  providerIds: { openlibrary: { work: `OL${n}W`, edition: `OL${n}M` } },
  title,
  subtitle: null,
  authors: [`Author ${n}`],
  description: null,
  publisher: null,
  publishedDate: "January 12, 2027",
  firstPublished: 2027,
  pageCount: null,
  language: "en",
  isbn10: null,
  isbn13: null,
  coverUrl: null,
});
const NOTHING: ShelfEntries = { isbns: [], keys: [], works: [] };
const fetched = vi.fn();
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.clearAllMocks();
  saveRegionAction.mockResolvedValue({ status: "saved" });
  fetched.mockImplementation(async () =>
    reply({
      ok: true,
      result: {
        books: [book(1, "The Heretics"), book(2, "Shore")],
        next: null,
      },
    }),
  );
  vi.stubGlobal("fetch", fetched);
});

function show(props: Partial<React.ComponentProps<typeof DiscoverTab>> = {}) {
  return renderWithIntl(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DiscoverTab
        row="soon"
        savedRegion="BD"
        entries={NOTHING}
        defaultFormat="ebook"
        {...props}
      />
    </QueryClientProvider>,
  );
}

const added = () => JSON.parse(addBookAction.mock.calls[0]![1].get("book"));

describe("Discover", () => {
  test("a cover opens the details, and says when the book comes out", async () => {
    show();
    const link = await screen.findByRole("link", { name: /The Heretics/ });
    expect(link).toHaveAttribute("href", "/app/discover/OL1W?edition=OL1M");
    expect(link).toHaveTextContent("Jan 12, 2027");
  });

  test("a book on the shelf opens the reader's page and still offers details", async () => {
    show({ entries: { ...NOTHING, works: [["OL1W", "my-book"]] } });
    expect(
      await screen.findByRole("link", { name: /^The Heretics/ }),
    ).toHaveAttribute("href", "/app/books/my-book");
    expect(
      screen.getByRole("link", { name: "Details of The Heretics" }),
    ).toHaveAttribute("href", "/app/discover/OL1W?edition=OL1M");
    expect(
      screen.queryByRole("button", { name: "Want to read The Heretics" }),
    ).toBeNull();
  });

  test("Want to read adds the book in the reader's format", async () => {
    addBookAction.mockResolvedValue({
      status: "added",
      workId: "new-id",
      title: "Shore",
      coverSaved: true,
    });
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Want to read Shore" }),
    );
    expect(await screen.findByText("On your shelf")).toBeInTheDocument();
    expect(added()).toMatchObject({
      title: "Shore",
      state: "planned",
      format: "ebook",
    });
  });

  test("changing the region asks for its books and remembers it", async () => {
    show({ row: "region" });
    const picker = await screen.findByRole("combobox", { name: "Region" });
    expect(picker).toHaveValue("BD");
    fireEvent.change(picker, { target: { value: "IN-WB" } });
    expect(
      await screen.findByRole("heading", { name: "Published in West Bengal" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(fetched.mock.lastCall?.[0]).toContain("region=IN-WB"),
    );
    expect(saveRegionAction).toHaveBeenCalledWith("IN-WB");
  });

  test("a slow catalogue is said calmly and can be asked again", async () => {
    fetched.mockImplementationOnce(async () =>
      reply({ ok: false, error: "busy" }, 503),
    );
    show();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("slow right now");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("link", { name: /The Heretics/ }),
    ).toBeInTheDocument();
  });

  test("shows every row, each with its own request", async () => {
    show({ row: null });
    await waitFor(() =>
      expect(
        screen.getAllByRole("link", { name: /The Heretics/ }),
      ).toHaveLength(6),
    );
    expect(fetched).toHaveBeenCalledTimes(6);
  });
});

describe("details", () => {
  const hero = (shelfBookId: string | null) =>
    renderWithIntl(
      <DetailsHero
        book={book(1, "The Heretics")}
        shelfBookId={shelfBookId}
        defaultFormat="paperback"
      />,
    );

  test("Reading adds it from today in the chosen format and opens its page", async () => {
    addBookAction.mockResolvedValue({
      status: "added",
      workId: "new-id",
      title: "The Heretics",
      coverSaved: true,
    });
    hero(null);
    fireEvent.change(screen.getByRole("combobox", { name: "Format" }), {
      target: { value: "audiobook" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reading" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/app/books/new-id"));
    expect(added()).toMatchObject({
      state: "reading",
      format: "audiobook",
      date: new Date().toLocaleDateString("en-CA"),
    });
  });

  test("Finished leaves the day for the reader to say", async () => {
    addBookAction.mockResolvedValue({
      status: "duplicate",
      title: "The Heretics",
    });
    hero(null);
    fireEvent.click(screen.getByRole("button", { name: "Finished" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "already on your shelf",
    );
    expect(added()).not.toHaveProperty("date");
    expect(push).not.toHaveBeenCalled();
  });

  test("a book on the shelf opens instead of being added twice", () => {
    hero("my-book");
    expect(
      screen.getByRole("link", { name: "Open your book" }),
    ).toHaveAttribute("href", "/app/books/my-book");
    expect(screen.queryByRole("button", { name: "Reading" })).toBeNull();
  });
});
