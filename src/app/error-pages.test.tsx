import { fireEvent, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import { SiteError } from "@/components/site-error";
import { renderWithIntl } from "@/test/render";

import { Brand, Errors } from "../../messages/en.json";

import AppError from "./(app)/app/error";
import GlobalError from "./global-error";

test("the app error page says books are safe and can try again", () => {
  const retry = vi.fn();
  renderWithIntl(<AppError retry={retry} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Your books are safe");
  expect(
    screen.getByRole("link", { name: "Back to your library" }),
  ).toHaveAttribute("href", "/app");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});

test("the whole-page error can try again", () => {
  const retry = vi.fn();
  renderWithIntl(<SiteError retry={retry} />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});

test("the last resort brings its own document, theme and messages", () => {
  vi.stubEnv("SITE_ERROR_MESSAGES", JSON.stringify({ Brand, Errors }));
  const html = renderToStaticMarkup(<GlobalError retry={() => {}} />);
  expect(html).toMatch(/<html lang="en" class="dark/);
  expect(html).toContain("Something went wrong");
});
