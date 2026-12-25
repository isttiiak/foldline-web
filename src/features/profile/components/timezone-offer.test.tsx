import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { renderWithIntl } from "@/test/render";

import { answerTimezoneAction } from "../server/actions";
import { TimezoneOffer } from "./timezone-offer";

vi.mock("../server/actions", () => ({ answerTimezoneAction: vi.fn() }));
const answer = vi.mocked(answerTimezoneAction);

function deviceIn(timeZone: string) {
  const real = Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
    ...real,
    timeZone,
  });
}

beforeEach(() => {
  answer.mockReset().mockResolvedValue({ status: "saved" });
});
afterEach(() => vi.restoreAllMocks());

test("offers the device's zone, and saves either answer", async () => {
  deviceIn("Asia/Dhaka");
  renderWithIntl(<TimezoneOffer />);
  expect(
    screen.getByRole("heading", { name: "Use Asia/Dhaka time?" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Use it" }));
  await vi.waitFor(() => expect(answer).toHaveBeenCalledWith("Asia/Dhaka"));
  await vi.waitFor(() =>
    expect(screen.getByRole("button", { name: "Keep UTC" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Keep UTC" }));
  await vi.waitFor(() => expect(answer).toHaveBeenLastCalledWith(null));
});

test("says so when it could not be saved", async () => {
  deviceIn("Asia/Dhaka");
  answer.mockImplementation(() => Promise.reject(new Error("offline")));
  renderWithIntl(<TimezoneOffer />);
  fireEvent.click(screen.getByRole("button", { name: "Use it" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "could not be saved",
  );
});

test("stays away when the device is on UTC too", () => {
  deviceIn("UTC");
  renderWithIntl(<TimezoneOffer />);
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
});
