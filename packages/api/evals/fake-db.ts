/**
 * Stands in for the database in tests and evals, with the filters of PostgREST that the API uses.
 * It has no access rules on purpose: so a query that forgets to ask for its own user is seen.
 */
export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

const ONE = "application/vnd.pgrst.object+json";

const value = (row: Row, path: string) =>
  path.split(".").reduce<unknown>((part, name) => (part as Row | null)?.[name], row);

function passes(row: Row, path: string, filter: string): boolean {
  const [, not, name, wanted] = filter.match(/^(not\.)?(\w+)\.(.*)$/s) ?? [];
  const found = value(row, path);
  const is = () => {
    if (name === "eq") return String(found) === wanted;
    if (name === "neq") return String(found) !== wanted;
    if (name === "gt") return String(found) > wanted!;
    if (name === "is") return String(found ?? null) === wanted;
    if (name === "ilike") {
      const part = wanted!.replace(/^[*%]|[*%]$/g, "").toLowerCase();
      return String(found).toLowerCase().includes(part);
    }
    throw new Error(`The stand-in database does not know ${path}=${filter}`);
  };
  return is() !== !!not;
}

export async function answerFromTables(tables: Tables, url: URL, init?: RequestInit) {
  const table = url.pathname.split("/").pop()!;
  const rows = tables[table];
  if (!rows) throw new Error(`The stand-in database has no table ${table}`);
  const isOne = new Headers(init?.headers).get("accept") === ONE;
  if (init?.method === "POST") {
    const row = { id: crypto.randomUUID(), ...JSON.parse(init.body as string) };
    rows.push(row);
    return Response.json(isOne ? row : [row]);
  }

  const join = (row: Row): Row => ({
    ...row,
    figures: tables.figures?.find(({ id }) => id === row.figure_id) ?? null,
    conversations: tables.conversations
      ?.filter(({ id }) => id === row.conversation_id)
      .map(join)[0],
  });
  const { order, limit, or, select, columns: _, ...filters } = Object.fromEntries(url.searchParams);
  // An ordinary join keeps the row, so a filter on it does not do what it looks like.
  const other = Object.keys(filters)
    .find((path) => path.includes("."))
    ?.split(".")[0];
  if (other && !select?.includes(`${other}!inner`)) throw new Error(`${other} needs !inner`);
  let found: Row[] = rows
    .map(join)
    .filter((row) => Object.entries(filters).every(([path, filter]) => passes(row, path, filter)));
  if (or) {
    const parts = or.slice(1, -1).split(",");
    found = found.filter((row) =>
      parts.some((part) => passes(row, part.split(".")[0]!, part.slice(part.indexOf(".") + 1))),
    );
  }
  if (order) {
    const [by, way] = order.split(".") as [string, string];
    const sign = way === "desc" ? -1 : 1;
    found.sort((a, b) => sign * String(a[by] ?? "").localeCompare(String(b[by] ?? "")));
  }
  found = found.slice(0, Number(limit ?? found.length));
  if (init?.method === "PATCH") {
    const change = JSON.parse(init.body as string);
    for (const { id } of found) Object.assign(rows.find((row) => row.id === id)!, change);
    found = found.map((row) => ({ ...row, ...change }));
  }
  if (!isOne) return Response.json(found);
  if (found.length === 1) return Response.json(found[0]);
  return Response.json({ code: "PGRST116", message: "not one row", details: "" }, { status: 406 });
}
