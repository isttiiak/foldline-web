import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { renderWithIntl } from "@/test/render";

import { updateProfileAction } from "../server/actions";
import { ProfileCard } from "./profile-card";

vi.mock("../server/actions", () => ({
  updateProfileAction: vi.fn(),
  uploadAvatarAction: vi.fn(),
  removeAvatarAction: vi.fn(),
}));
const update = vi.mocked(updateProfileAction);

const profile = {
  id: "me",
  email: "reader@example.test",
  displayName: "Mitu",
  avatarSrc: null,
  hasOwnPhoto: false,
  hasProviderPhoto: false,
  bio: null,
  timezone: "Asia/Dhaka",
  timezoneAsked: true,
  preferredFormats: ["paperback" as const],
  favouriteGenres: ["Poetry"],
  memberSince: "2026-10-01T00:00:00Z",
  booksOnShelf: 3,
  hideStats: false,
  ratingScale: "stars" as const,
  region: null,
};
const card = () =>
  renderWithIntl(
    <ProfileCard profile={profile} timeZones={["UTC", "Asia/Dhaka"]} />,
  );
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  update.mockReset();
});

test("shows the details once, with the form and photo hint only while editing", () => {
  card();
  expect(screen.getAllByText("Poetry")).toHaveLength(1);
  expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  expect(button("Add a photo")).toBeInTheDocument();
  fireEvent.click(button("Edit profile"));
  expect(screen.getByLabelText("Name")).toHaveFocus();
  expect(screen.getAllByText("Poetry")).toHaveLength(1);
});

test("Cancel goes back without saving, to the button it came from", async () => {
  card();
  fireEvent.click(button("Edit profile"));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "No" } });
  fireEvent.click(button("Cancel"));
  await waitFor(() => expect(button("Edit profile")).toHaveFocus());
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(button("Edit profile"));
  expect(screen.getByLabelText("Name")).toHaveValue("Mitu");
});

test("saving closes the form; a failure keeps it open with what was typed", async () => {
  update.mockResolvedValueOnce({ status: "error", reason: "generic" });
  update.mockResolvedValueOnce({ status: "saved", savedAt: 1 });
  card();
  fireEvent.click(button("Edit profile"));
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "Rafi" },
  });
  fireEvent.click(screen.getByLabelText("Ebook"));
  fireEvent.click(button("Save changes"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "nothing was saved",
  );
  expect(screen.getByLabelText("Name")).toHaveValue("Rafi");
  expect(screen.getByLabelText("Ebook")).toBeChecked();

  fireEvent.click(button("Save changes"));
  expect(await screen.findByText("Saved. Lovely.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  const sent = update.mock.calls[1]![1];
  expect(sent.get("displayName")).toBe("Rafi");
  expect(sent.getAll("preferredFormats")).toEqual(["paperback", "ebook"]);
});
