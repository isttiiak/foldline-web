import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { renderWithIntl } from "@/test/render";

import { setBookTagsAction } from "../server/actions";
import { BookOrganise } from "./book-organise";

vi.mock("../server/actions", () => ({
  setBookTagsAction: vi.fn(),
  setBookShelvesAction: vi.fn(),
}));
const save = vi.mocked(setBookTagsAction);

const names = () =>
  screen
    .getAllByRole("button", { name: /^Remove the tag / })
    .map((b) => b.getAttribute("aria-label")?.replace("Remove the tag ", ""));

beforeEach(() => {
  save.mockReset().mockResolvedValue({ status: "saved" });
  renderWithIntl(
    <BookOrganise
      workId="w"
      tags={["cosy"]}
      allTags={["cosy", "train", "rain"]}
      shelves={[]}
      shelfIds={[]}
    />,
  );
});

test("adding or removing a tag saves by itself", async () => {
  fireEvent.click(screen.getByRole("button", { name: "Add the tag train" }));
  expect(save).toHaveBeenCalledWith({ workId: "w", names: ["cosy", "train"] });
  await waitFor(() =>
    expect(screen.getByRole("status")).not.toBeEmptyDOMElement(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Remove the tag cosy" }));
  expect(save).toHaveBeenLastCalledWith({ workId: "w", names: ["train"] });
});

test("a tag that could not be saved goes away again, and says so", async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Add the tag train" }));
  });
  save.mockResolvedValueOnce({ status: "error", reason: "generic" });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Add the tag rain" }));
  });
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(names()).toEqual(["cosy", "train"]);
});
