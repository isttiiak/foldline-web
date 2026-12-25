import "fake-indexeddb/auto";

import { beforeEach, describe, expect, test, vi } from "vitest";

import { isAnotherReaders, type SyncOutcome } from "@/features/progress/sync";

import {
  clearQueue,
  countQueued,
  enqueueProgress,
  flushProgressQueue,
  listQueued,
} from "./queue";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

let order = 0;
async function queue(entryId: string, userId?: string) {
  await enqueueProgress({
    readId: "33333333-3333-4333-8333-333333333333",
    unit: "pages",
    value: 10,
    today: "2026-10-01",
    entryId,
    ...(userId ? { userId } : {}),
    queuedAt: (order += 1),
  });
}

/** Answers like `POST /api/progress` does for the reader who is signed in. */
function serverFor(userId: string) {
  return vi.fn(async (_url: unknown, init?: RequestInit) => {
    const { entries } = JSON.parse(String(init?.body)) as {
      entries: unknown[];
    };
    const outcomes = entries.map((entry): SyncOutcome =>
      isAnotherReaders(entry, userId) ? "kept" : "logged",
    );
    return Response.json({ ok: true, outcomes });
  });
}

const ids = async () => (await listQueued()).map((entry) => entry.entryId);

describe("progress waiting on a shared device", () => {
  beforeEach(() => clearQueue());

  test("only the signed-in reader's entries are sent off; the others wait", async () => {
    await queue("a1", A);
    await queue("b1", B);
    await queue("a2", A);

    const summary = await flushProgressQueue(serverFor(B));
    expect(summary).toEqual({
      logged: 1,
      rejected: 0,
      remaining: 0,
      stopped: null,
    });
    expect(await ids()).toEqual(["a1", "a2"]);

    expect(await flushProgressQueue(serverFor(A))).toMatchObject({ logged: 2 });
    expect(await ids()).toEqual([]);
  });

  test("a full batch of someone else's entries does not block this reader's", async () => {
    for (let i = 0; i < 60; i += 1) await queue(`a${i}`, A);
    await queue("b1", B);
    const server = serverFor(B);
    expect(await flushProgressQueue(server)).toMatchObject({ logged: 1 });
    expect(server).toHaveBeenCalledTimes(2);
    expect(await ids()).toHaveLength(60);
  });

  test("the count and sign-out cover one reader; entries without an owner count as theirs", async () => {
    await queue("a1", A);
    await queue("b1", B);
    await queue("old");
    expect(await countQueued(B)).toBe(2);
    await clearQueue(B);
    expect(await ids()).toEqual(["a1"]);
    await clearQueue();
    expect(await ids()).toEqual([]);
  });
});
