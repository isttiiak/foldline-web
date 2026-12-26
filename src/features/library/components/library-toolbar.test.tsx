import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import messages from "../../../../messages/en.json";

import { countByState, type LibraryParams } from "../query";
import { LibraryToolbar } from "./library-toolbar";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/features/shelves/server/actions", () => ({
  createSmartShelfAction: vi.fn(),
}));

const base: LibraryParams = { q: "", sort: "added", pages: 1 };
const counts = countByState([]);

function ui(params: LibraryParams) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <LibraryToolbar params={params} counts={counts} />
    </NextIntlClientProvider>
  );
}

describe("LibraryToolbar search box", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    replace.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  const box = () => screen.getByLabelText("Search your library");

  test("updates the address after a pause", () => {
    render(ui(base));
    fireEvent.change(box(), { target: { value: "abc" } });
    expect(replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(replace).toHaveBeenCalledWith("/app?q=abc", { scroll: false });
  });

  test("an older echo from the address never eats what was typed since", () => {
    const { rerender } = render(ui(base));
    fireEvent.change(box(), { target: { value: "abc" } });
    act(() => vi.advanceTimersByTime(300));
    // More letters arrive before the address catches up.
    fireEvent.change(box(), { target: { value: "abcd" } });
    rerender(ui({ ...base, q: "abc" }));
    expect(box()).toHaveValue("abcd");
  });

  test("following a link or going back replaces the box", () => {
    const { rerender } = render(ui({ ...base, q: "abc" }));
    expect(box()).toHaveValue("abc");
    rerender(ui({ ...base, q: "other" }));
    expect(box()).toHaveValue("other");
    rerender(ui(base));
    expect(box()).toHaveValue("");
  });

  test("Escape clears the box", () => {
    render(ui({ ...base, q: "abc" }));
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(box()).toHaveValue("");
  });
});

describe("LibraryToolbar organising filters", () => {
  const tag = { id: "11111111-1111-4111-8111-111111111111", name: "cosy" };

  const openFilters = () =>
    fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));

  test("wait behind one button, and what is on shows as a chip", () => {
    replace.mockReset();
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LibraryToolbar
          params={{ ...base, format: "ebook", tag: tag.id }}
          counts={counts}
          tags={[tag]}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByLabelText("Tag")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Filters, 2 on" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Format: Ebook")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Clear tag filter cosy" }),
    );
    expect(replace).toHaveBeenCalledWith("/app?format=ebook", {
      scroll: false,
    });
    openFilters();
    // The name is the label alone, without the choices in the menu.
    expect(screen.getByRole("combobox", { name: "Tag" })).toHaveValue(tag.id);
  });

  test("appear only when there is something to filter by", () => {
    const { rerender } = render(ui(base));
    openFilters();
    expect(screen.queryByLabelText("Tag")).not.toBeInTheDocument();
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LibraryToolbar params={base} counts={counts} tags={[tag]} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByLabelText("Tag")).toBeInTheDocument();
    expect(screen.queryByLabelText("Shelf")).not.toBeInTheDocument();
  });

  test("offer to save a filtered view as a smart shelf", () => {
    const { rerender } = render(ui(base));
    expect(
      screen.queryByRole("button", { name: "Save as a smart shelf" }),
    ).not.toBeInTheDocument();
    rerender(ui({ ...base, state: "planned" }));
    expect(
      screen.getByRole("button", { name: "Save as a smart shelf" }),
    ).toBeInTheDocument();
  });

  test("renders series select when series exist and clears active series badge", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LibraryToolbar
          params={base}
          counts={counts}
          seriesNames={["Earthsea", "Himu"]}
        />
      </NextIntlClientProvider>,
    );
    openFilters();
    const select = screen.getByLabelText("Series");
    fireEvent.change(select, { target: { value: "Earthsea" } });
    expect(replace).toHaveBeenCalledWith("/app?series=Earthsea", {
      scroll: false,
    });

    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LibraryToolbar
          params={{ ...base, series: "Earthsea" }}
          counts={counts}
          seriesNames={["Earthsea", "Himu"]}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Series: Earthsea")).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Series order" }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Clear series filter Earthsea" }),
    );
    expect(replace).toHaveBeenCalledWith("/app", { scroll: false });
  });
});
