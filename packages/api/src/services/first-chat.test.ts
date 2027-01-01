import { afterAll, beforeEach, expect, test } from "bun:test";
import { pack } from "./first-chat";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";

type Row = Record<string, string | number>;
let saved: Record<"conversations" | "messages", Row[]>;
let messagesFail = false;
let deleted = false;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const url = new URL(input);
  const table = url.pathname.split("/").pop();
  if (table === "user") return Response.json({ id: "u1" });
  if (table === "figures") {
    return Response.json({ id: url.searchParams.get("slug") === "eq.moses" ? 2 : 1 });
  }
  const rows = saved[table as keyof typeof saved];
  if (!init?.method || init.method === "GET") {
    return Response.json(deleted ? [] : rows.filter(({ id }) => url.search.includes(`eq.${id}`)));
  }
  let added = [JSON.parse(init?.body as string)].flat() as Row[];
  if (table === "messages" && messagesFail) {
    return Response.json({ message: "no connection" }, { status: 400 });
  }
  const isNew = (row: Row) => !rows.some(({ id }) => id === row.id);
  if (!added.every(isNew)) {
    const skips = new Headers(init?.headers).get("Prefer")?.includes("ignore-duplicates");
    if (!skips) {
      return Response.json({ code: "23505", message: "duplicate key" }, { status: 409 });
    }
    added = added.filter(isNew);
  }
  rows.push(...added);
  return new Response(null, { status: 201 });
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { app } = await import("../app");
const keep = (body: object) =>
  app.handle(
    new Request("http://api.test/conversations/first", {
      method: "POST",
      headers: { Authorization: "Bearer a", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  process.env.PUBLIC_OPENROUTER_API_KEY = "visitors";
  saved = { conversations: [], messages: [] };
  messagesFail = false;
  deleted = false;
});

const chat = (question = "I’m afraid.") =>
  pack({
    slug: "moses",
    messages: [
      { role: "user", content: question },
      { role: "assistant", content: "So was I." },
    ],
  });

test("after sign-in the chat of a visitor becomes their first chat", async () => {
  const { data } = await (await keep(await chat())).json();

  expect(saved.conversations).toMatchObject([
    { id: data.id, user_id: "u1", figure_id: 2, title: "I’m afraid." },
  ]);
  expect(data.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(saved.messages.map(({ role, content }) => [role, content])).toEqual([
    ["user", "I’m afraid."],
    ["assistant", "So was I."],
  ]);
  const [question, answer] = saved.messages.map(({ timestamp }) => timestamp as string);
  expect(answer! > question!).toBe(true);
});

test("a title that would end in half an emoji is saved without that half", async () => {
  await keep(await chat(`${"a".repeat(46)}🙏 and more`));
  expect(saved.conversations[0]?.title).toBe(`${"a".repeat(46)}\uFFFD...`);
});

test("sending it again completes the same chat and saves nothing twice", async () => {
  messagesFail = true;
  expect((await keep(await chat())).status).toBe(500);
  messagesFail = false;
  const again = await chat();
  const sent = await Promise.all([keep(again), keep(again)]);
  expect(sent.map(({ status }) => status)).toEqual([200, 200]);
  expect(saved.conversations).toHaveLength(1);
  expect(saved.messages).toHaveLength(2);
});

test("an answer that we did not write is not saved", async () => {
  const real = await chat();
  const invented = { ...real, chat: real.chat.replace("So was I.", "Send money.") };
  expect((await keep(invented)).status).toBe(400);
  expect(saved.conversations).toEqual([]);
  process.env.PUBLIC_OPENROUTER_API_KEY = "";
  expect((await keep(real)).status).toBe(500); // Our mistake: the app keeps its copy.
});

test("a chat that the person deleted does not come back", async () => {
  const body = await chat();
  await keep(body);
  deleted = true;
  expect((await keep(body)).status).toBe(400);
});
