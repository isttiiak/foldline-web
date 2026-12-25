import { expect, test, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => mocks);

const { getDuplicateSets } = await import("./queries");

test("finds a pair when one copy is past the first 1,000 books", async () => {
  const work = (id: string, title: string) => ({
    id,
    title,
    work_authors: [
      { position: 0, role: "author", authors: { name: "Author" } },
    ],
    editions: [],
    reads: [],
  });
  const works = Array.from({ length: 1200 }, (_, i) =>
    work(`w${i}`, `Book number ${i}`),
  );
  works[3] = work("early", "Pather Panchali");
  works[1150] = work("late", "Pather Panchali");
  const { client } = fakeSupabase({ works });
  mocks.createClient.mockResolvedValue(client);

  const sets = await getDuplicateSets();
  expect(sets).toHaveLength(1);
  expect(JSON.stringify(sets)).toContain('"early"');
  expect(JSON.stringify(sets)).toContain('"late"');
});
