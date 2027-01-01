import { afterAll, beforeEach, expect, test } from "bun:test";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";
process.env.OPENROUTER_API_KEY = "key";

const id = "3f0c1b52-7c0e-4f6e-9a55-0d6b6a1c9e11";
const figure = { slug: "jesus", display_name: "Jesus", description: "", is_active: true };
const chat = { id, user_id: "owner", title: "A heavy day", is_bookmarked: false, figures: figure };
const message = { id: "m1", role: "user", content: "private words" };

let changes: string[] = [];
let deleted = false;
let databaseDown = false;
const realFetch = globalThis.fetch;
// A database without rules of its own: it only applies the filters the API sends.
globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const table = url.pathname.split("/").pop();
  const method = init?.method ?? "GET";
  const single = new Headers(init?.headers).get("accept")?.includes("object");
  if (table === "user") {
    return Response.json({ id: new Headers(init?.headers).get("authorization")?.split(" ")[1] });
  }
  if (table === "users") return Response.json({ preferences: {} });
  if (table === "conversations") {
    if (databaseDown) return Response.json({ message: "no connection" }, { status: 400 });
    const filter = url.searchParams.get("user_id");
    const hidden = deleted && url.searchParams.get("is_deleted") === "eq.false";
    const rows = !hidden && (!filter || filter === "eq.owner") ? [chat] : [];
    if (method !== "GET" && rows.length) changes.push(method);
    if (!single) return Response.json(rows);
    if (rows.length) return Response.json(chat);
    return Response.json({ code: "PGRST116", message: "0 rows" }, { status: 406 });
  }
  if (method !== "GET") {
    changes.push(method);
    return Response.json({ share_token: "new" });
  }
  if (table === "messages") return Response.json([message]);
  return Response.json({ code: "PGRST116", message: "0 rows" }, { status: 406 });
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { app } = await import("../app");
const call = (user: string, method: string, path: string, body?: object) =>
  app.handle(
    new Request(`http://api.test${path}`, {
      method,
      headers: { Authorization: `Bearer ${user}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    }),
  );

beforeEach(() => {
  changes = [];
  deleted = false;
  databaseDown = false;
});

const actions: [string, string, object?][] = [
  ["GET", `/conversations/${id}`],
  ["GET", `/conversations/${id}/messages`],
  ["PATCH", `/conversations/${id}`, { title: "Mine now" }],
  ["PATCH", `/conversations/${id}/bookmark`],
  ["POST", `/conversations/${id}/share`],
  ["DELETE", `/conversations/${id}`],
];

test.each(
  actions,
)("%s %s works for the owner and not for another user", async (method, path, body) => {
  expect((await call("owner", method, path, body)).status).toBe(200);
  changes = [];

  const res = await call("other", method, path, body);
  expect(res.status).toBe(500);
  expect(await res.text()).not.toMatch(/private words|heavy day/);
  expect(changes).toEqual([]);
});

test("the list holds only the user's own chats", async () => {
  expect((await (await call("owner", "GET", "/conversations")).json()).data).toHaveLength(1);
  expect((await (await call("other", "GET", "/conversations")).json()).data).toEqual([]);
});

test("another user cannot write in the chat", async () => {
  const res = await call("other", "POST", "/chats/converse", { conversationId: id, message: "hi" });
  expect(res.status).toBe(500);
  expect(changes).toEqual([]);
});

test("a deleted chat does not open and cannot be shared", async () => {
  deleted = true;
  for (const [method, path] of [
    ["GET", "messages"],
    ["POST", "share"],
  ]) {
    const res = await call("owner", method!, `/conversations/${id}/${path}`);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("private words");
  }
  expect(changes).toEqual([]);
});

test("a database error is not called a missing chat", async () => {
  databaseDown = true;
  const res = await call("owner", "GET", `/conversations/${id}/messages`);
  expect((await res.json()).error).toContain("no connection");
});
