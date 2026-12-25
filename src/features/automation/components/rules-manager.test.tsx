import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { UndoProvider } from "@/features/undo/components/undo-toast";
import { renderWithIntl } from "@/test/render";

import { previewRulesAction, runRulesNowAction } from "../server/actions";
import { RulesManager } from "./rules-manager";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/undo/server/actions", () => ({ undoAction: vi.fn() }));
vi.mock("../server/actions", () => ({
  createRuleAction: vi.fn(),
  deleteRuleAction: vi.fn(),
  toggleRuleAction: vi.fn(),
  previewRulesAction: vi.fn(),
  runRulesNowAction: vi.fn(),
}));
const preview = vi.mocked(previewRulesAction);
const runNow = vi.mocked(runRulesNowAction);

function renderRules() {
  renderWithIntl(
    <UndoProvider>
      <RulesManager
        rules={[
          {
            id: "r1",
            name: "Shelve finished books",
            trigger: "read_state_changed",
            conditions: { state: "finished", tagId: null, format: null },
            action: { type: "add_tag", tagId: "t1" },
            enabled: true,
            createdAt: "2026-10-01T00:00:00Z",
          },
        ]}
        shelves={[]}
        tags={[]}
      />
    </UndoProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Run rules now" }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("asks with the number of books, runs, then offers undo", async () => {
  preview.mockResolvedValue({ status: "saved", books: 12 });
  runNow.mockResolvedValue({
    status: "saved",
    books: 12,
    undo: { id: "u1", label: "Ran your rules on 12 books" },
  });
  renderRules();
  expect(await screen.findByRole("alertdialog")).toHaveTextContent(
    "This changes 12 books. Books you moved by hand may move again.",
  );
  expect(runNow).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Run rules" }));
  expect(await screen.findByText("Updated 12 books.")).toBeInTheDocument();
  expect(screen.getByText("Ran your rules on 12 books")).toBeInTheDocument();
});

test("does not ask when nothing would change", async () => {
  preview.mockResolvedValue({ status: "saved", books: 0 });
  renderRules();
  expect(
    await screen.findByText("Everything already matches your rules."),
  ).toBeInTheDocument();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(runNow).not.toHaveBeenCalled();
});
