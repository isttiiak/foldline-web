import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { ImageOr } from "./image-or";

const ui = (src: string) => (
  <ImageOr src={src} width={10} height={10} fallback={<p>designed cover</p>} />
);

test("a picture that cannot load gives way to the fallback, until the address changes", () => {
  const { container, rerender } = render(ui("https://covers.test/gone.jpg"));
  expect(screen.queryByText("designed cover")).not.toBeInTheDocument();
  fireEvent.error(container.querySelector("img")!);
  expect(screen.getByText("designed cover")).toBeInTheDocument();
  expect(container.querySelector("img")).toBeNull();

  rerender(ui("https://covers.test/there.jpg"));
  expect(container.querySelector("img")).toHaveAttribute(
    "src",
    "https://covers.test/there.jpg",
  );
});
