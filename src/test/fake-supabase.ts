type Row = Record<string, unknown>;
type Reply = { data: unknown; error: { message: string } | null };

/** PostgREST never returns more than this many rows at once. */
const SERVER_CAP = 1000;

export type FakeWrite = {
  table: string;
  kind: "insert" | "update" | "upsert" | "delete";
  values: unknown;
};

export type FakeRead = { table: string; rows: Row[] };

/** Split "a, b(c, d), e" at the commas outside brackets. */
function splitColumns(columns: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const char of columns) {
    if (char === "," && depth === 0) {
      parts.push("");
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Only the columns a select asks for, embedded tables included. */
function project(value: unknown, columns: string): unknown {
  if (Array.isArray(value)) return value.map((row) => project(row, columns));
  if (value === null || typeof value !== "object") return value;
  const row = value as Row;
  const picked: Row = {};
  for (const part of splitColumns(columns)) {
    if (part === "*") Object.assign(picked, row);
    const [, name, inner] = /^(\w+)[^(]*(?:\(([\s\S]*)\))?$/.exec(part) ?? [];
    if (name && name in row) {
      picked[name] = inner ? project(row[name], inner) : row[name];
    }
  }
  return picked;
}

/**
 * A stand-in for the Supabase client in unit tests. It pages like the real API
 * (1,000 rows at most, whatever the query asks for), filters with `eq` and `in`
 * on columns the rows have, returns only the selected columns, and records reads
 * and writes (tables themselves never change).
 */
export function fakeSupabase(
  tables: Record<string, Row[] | { error: string }>,
) {
  const writes: FakeWrite[] = [];
  const reads: FakeRead[] = [];

  function from(table: string) {
    const source = tables[table] ?? [];
    const failure = "error" in source ? { message: source.error } : null;
    let rows = "error" in source ? [] : (source as Row[]);
    const keep = (column: string, wanted: (value: unknown) => boolean) => {
      rows = rows.filter((row) => !(column in row) || wanted(row[column]));
      return query;
    };
    let first = 0;
    let last = SERVER_CAP - 1;
    let single = false;
    let columns = "*";

    const reply = (): Reply => {
      if (failure) return { data: null, error: failure };
      const page = rows
        .slice(first, Math.min(last + 1, first + SERVER_CAP))
        .map((row) => project(row, columns) as Row);
      reads.push({ table, rows: page });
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
      single() {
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
      upsert(values: Row[]) {
        writes.push({ table, kind: "upsert", values });
        rows = values;
        return query;
      },
      delete() {
        writes.push({ table, kind: "delete", values: null });
        return query;
      },
      select(asked = "*") {
        columns = asked;
        return query;
      },
      order: () => query,
      eq: (column: string, value: unknown) => keep(column, (v) => v === value),
      in: (column: string, values: readonly unknown[]) =>
        keep(column, (v) => values.includes(v)),
      gte: () => query,
      lt: () => query,
      not: () => query,
      then<T>(resolve: (value: Reply) => T, reject?: (reason: unknown) => T) {
        return Promise.resolve(reply()).then(resolve, reject);
      },
    };
    return query;
  }

  return { client: { from }, reads, writes };
}
