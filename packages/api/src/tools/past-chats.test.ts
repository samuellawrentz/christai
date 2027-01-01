import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { createClient } from "@supabase/supabase-js";
import { answerFromTables, type Tables } from "../../evals/fake-db";
import { pastChats } from "./past-chats";

const OPEN_CHAT = "3f0c1b52-7c0e-4f6e-9a55-0d6b6a1c9e11";
const chat = (id: string, user_id: string, title: string | null, day: string, more = {}) => ({
  ...{ id, user_id, title, created_at: day, last_message_at: day, is_deleted: false },
  ...{ figure_id: 1, ...more },
});
const message = (conversation_id: string, user_id: string, content: string, day: string) => ({
  ...{ conversation_id, user_id, content, role: "user", timestamp: day },
});
const tables: Tables = {
  figures: [{ id: 1, slug: "jesus", display_name: "Jesus", is_active: true }],
  conversations: [
    chat(OPEN_CHAT, "anna", "Open chat", "2027-01-05"),
    chat("job", "anna", "A hard week at work", "2027-01-02"),
    chat("old", "anna", null, "2026-12-01", { last_message_at: null, figure_id: 2 }),
    chat("gone", "anna", "Deleted secret", "2027-01-03", { is_deleted: true }),
    chat("his", "ben", "Ben and his boss", "2027-01-04"),
  ],
  messages: [
    message(OPEN_CHAT, "anna", "my boss, in this chat", "2027-01-05"),
    message("job", "anna", "My boss shouts.", "2027-01-02"),
    { ...message("job", "anna", "Your boss is not your judge.", "2027-01-02"), role: "assistant" },
    message(
      "old",
      "anna",
      `${"x".repeat(500)} My mom lives in Lisbon. ${"y".repeat(500)}`,
      "2026-12-01",
    ),
    message("gone", "anna", "deleted words about my boss", "2027-01-03"),
    message("his", "ben", "ben hates his boss", "2027-01-04"),
  ],
};
let asked: URL[] = [];
let fails = false;
let hangs = false;
const logged: unknown[] = [];
const spies = (["log", "error"] as const).map((level) =>
  spyOn(console, level).mockImplementation((...args) => void logged.push(...args)),
);
afterAll(() => {
  for (const spy of spies) spy.mockRestore();
});
beforeEach(() => {
  asked = [];
  fails = false;
});

const supabase = createClient("http://supabase.test", "anon", {
  global: {
    fetch: (async (input: string, init?: RequestInit) => {
      asked.push(new URL(input));
      if (hangs) {
        await new Promise((_, stop) => {
          init!.signal!.onabort = () => stop(init!.signal!.reason);
        });
      }
      if (fails) return Response.json({ message: "down" }, { status: 500 });
      return answerFromTables(tables, new URL(input), init);
    }) as typeof fetch,
  },
});
const past = pastChats(supabase, "anna", OPEN_CHAT);
const search = (words: string) =>
  past.tools.searchPastChats.execute({ words }) as Promise<Record<string, { userWrote: string }[]>>;

test("the titles are the user's own earlier chats, newest first", async () => {
  const titles = await past.titles();
  expect(titles).toContain(
    "- 2027-01-02, with Jesus: A hard week at work\n- 2026-12-01: no title\n",
  );
  expect(titles).not.toMatch(/Ben|Deleted|Open chat/);
  expect(await pastChats(supabase, "someone new", OPEN_CHAT).titles()).toBe("");
});

test("a search finds only what this user wrote, in chats that are not deleted", async () => {
  const job = {
    ...{ date: "2027-01-02", chat: "A hard week at work", writtenTo: "Jesus" },
    userWrote: "My boss shouts.",
  };
  const { found, newestMessages } = await search("boss work");
  expect(found).toEqual([job]);
  expect(newestMessages).toEqual([job, expect.objectContaining({ date: "2026-12-01" })]);
});

test("the message with the most words comes first, cut around the longest word", async () => {
  const { found } = await search("is lives lisbon boss");
  expect(found!.map(({ userWrote }) => userWrote)).toEqual([
    expect.stringMatching(/^\.\.\.x+ My mom lives in Lisbon\. y+\.\.\.$/),
    "My boss shouts.",
  ]);
});

test("a short word is searched too", async () => {
  const { found } = await search("mother mom");
  expect(found).toHaveLength(1);
});

test("words from the model cannot change the filter", async () => {
  await search("boss*,user_id.eq.ben),or=(role a% sister");
  const filter = asked.find(({ search }) => search.includes("&or="))!.searchParams;
  expect(filter.get("user_id")).toBe("eq.anna");
  const words = ["boss", "user", "id", "eq", "ben"];
  expect(filter.getAll("or")).toEqual([`(${words.map((w) => `content.ilike.*${w}*`).join()})`]);
});

test("a database that hangs does not hang the answer", async () => {
  hangs = true;
  const start = Date.now();
  expect(await past.titles()).toBe("");
  expect(Date.now() - start).toBeLessThan(1500);
  await expect(search("boss")).rejects.toThrow("not searched");
  expect(Date.now() - start).toBeLessThan(4500);
  hangs = false;
});

test("without the earlier chats the answer still comes, and no words reach the log", async () => {
  fails = true;
  expect(await past.titles()).toBe("");
  await expect(search("divorce")).rejects.toThrow("not searched");
  expect(logged.join()).toContain("searchPastChats");
  expect(logged.join()).not.toContain("divorce");
});

test("the chat gets the earlier chats, but not for a child, and not when memory is off", async () => {
  Object.assign(process.env, { SUPABASE_URL: "http://supabase.test", SUPABASE_ANON_KEY: "anon" });
  const { app } = await import("../app");
  const realFetch = globalThis.fetch;
  const ask = async (preferences?: object) => {
    let request = "";
    tables.users = preferences ? [{ id: "anna", preferences }] : [];
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      if (url.pathname === "/auth/v1/user") return Response.json({ id: "anna" });
      if (url.host === "supabase.test") return answerFromTables(tables, url, init);
      request = init?.body as string;
      return new Response('data: {"choices":[{"finish_reason":"stop"}]}\n\n');
    }) as typeof fetch;
    const res = await app.handle(
      new Request("http://api.test/chats/converse", {
        method: "POST",
        headers: { Authorization: "Bearer a", "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: OPEN_CHAT, message: "Hello" }),
      }),
    );
    await res.text();
    return [request.includes("A hard week at work"), request.includes("searchPastChats")];
  };
  expect(await ask({})).toEqual([true, true]);
  expect(await ask({ age_group: "child" })).toEqual([false, false]);
  expect(await ask({ memory: "off" })).toEqual([false, false]);
  expect(await ask()).toEqual([false, false]); // The preferences did not load.
  process.env.PAST_CHATS = "off";
  expect(await ask({})).toEqual([false, false]);
  delete process.env.PAST_CHATS;
  globalThis.fetch = realFetch;
});
