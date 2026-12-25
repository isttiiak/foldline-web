type Row = Record<string, unknown>;
type Reply = { data: unknown; error: { message: string } | null };

/** PostgREST never returns more than this many rows at once. */
const SERVER_CAP = 1000;

export type FakeWrite = {
  table: string;
  kind: "insert" | "update";
  values: unknown;
};

/**
 * A stand-in for the Supabase client in unit tests. It pages like the real API
 * (1,000 rows at most, whatever the query asks for) and records writes. Filters
 * are ignored: give each table just the rows a test needs.
 */
export function fakeSupabase(
  tables: Record<string, Row[] | { error: string }>,
) {
  const writes: FakeWrite[] = [];

  function from(table: string) {
    const source = tables[table] ?? [];
    const failure = "error" in source ? { message: source.error } : null;
    const rows = "error" in source ? [] : (source as Row[]);
    let first = 0;
    let last = SERVER_CAP - 1;
    let single = false;

    const reply = (): Reply => {
      if (failure) return { data: null, error: failure };
      const page = rows.slice(first, Math.min(last + 1, first + SERVER_CAP));
      return { data: single ? (page[0] ?? null) : page, error: null };
    };

    const query = {
      range(from: number, to: number) {
        first = from;
        last = to;
        return query;
      },
      limit(count: number, options?: { referencedTable?: string }) {
        if (!options?.referencedTable) last = first + count - 1;
        return query;
      },
      maybeSingle() {
        single = true;
        return query;
      },
      insert(values: unknown) {
        writes.push({ table, kind: "insert", values });
        return query;
      },
      update(values: unknown) {
        writes.push({ table, kind: "update", values });
        return query;
      },
      select: () => query,
      order: () => query,
      eq: () => query,
      in: () => query,
      gte: () => query,
      lt: () => query,
      not: () => query,
      then<T>(resolve: (value: Reply) => T, reject?: (reason: unknown) => T) {
        return Promise.resolve(reply()).then(resolve, reject);
      },
    };
    return query;
  }

  return { client: { from }, writes };
}
