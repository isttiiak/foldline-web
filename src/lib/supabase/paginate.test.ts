import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { chunkItems, fetchAllPages } = await import("./paginate");

describe("chunkItems", () => {
  test("splits arrays into fixed-size chunks", () => {
    expect(chunkItems([], 3)).toEqual([]);
    expect(chunkItems([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe("fetchAllPages", () => {
  test("fetches multiple pages until a short page arrives", async () => {
    const pages = [[1, 2, 3], [4, 5, 6], [7]];
    const fetchPage = vi.fn(async (from: number, to: number) => {
      const index = from / 3;
      expect(to).toBe(from + 2);
      return { data: pages[index] ?? [], error: null };
    });

    const result = await fetchAllPages(fetchPage, { pageSize: 3, maxRows: 20 });
    expect(result).toEqual({ data: [1, 2, 3, 4, 5, 6, 7], error: null });
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  test("stops at maxRows even if pages stay full", async () => {
    const fetchPage = vi.fn(async (from: number) => ({
      data: [from, from + 1],
      error: null,
    }));

    const result = await fetchAllPages(fetchPage, { pageSize: 2, maxRows: 4 });
    expect(result).toEqual({ data: [0, 1, 2, 3], error: null });
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  test("returns error and stops on the failing page", async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({ data: [1, 2], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "boom" } });

    const result = await fetchAllPages(fetchPage, { pageSize: 2, maxRows: 10 });
    expect(result).toEqual({ data: [1, 2], error: { message: "boom" } });
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
