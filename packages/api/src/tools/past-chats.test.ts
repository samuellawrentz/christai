import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { createClient } from "@supabase/supabase-js";
import { answerFromTables, type Tables } from "../../evals/fake-db";
import { pastChats } from "./past-chats";

const chat = (id: string, user_id: string, title: string | null, day: string, more = {}) => ({
  ...{ id, user_id, title, created_at: day, last_message_at: day, is_deleted: false },
  ...{ figure_id: 1, ...more },
});
const message = (conversation_id: string, user_id: string, content: string, day: string) => ({
  ...{ conversation_id, user_id, content, role: "user", timestamp: day },
});
const tables: Tables = {
  figures: [{ id: 1, display_name: "Jesus" }],
  conversations: [
    chat("now", "anna", "Open chat", "2027-01-05"),
    chat("job", "anna", "A hard week at work", "2027-01-02"),
    chat("old", "anna", "My sister", "2026-12-01", { last_message_at: null }),
    chat("gone", "anna", "Deleted secret", "2027-01-03", { is_deleted: true }),
    chat("his", "ben", "Ben and his boss", "2027-01-04"),
  ],
  messages: [
    message("now", "anna", "my boss, in this chat", "2027-01-05"),
    message("job", "anna", "My boss shouts at me.", "2027-01-02"),
    { ...message("job", "anna", "Your boss is not your judge.", "2027-01-02"), role: "assistant" },
    message("old", "anna", `My sister moved away. ${"x".repeat(500)}`, "2026-12-01"),
    message("gone", "anna", "deleted words about my boss", "2027-01-03"),
    message("his", "ben", "ben hates his boss", "2027-01-04"),
  ],
};
let asked: URL[] = [];
let fails = false;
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
      if (fails) return Response.json({ message: "down" }, { status: 500 });
      return answerFromTables(tables, new URL(input), init);
    }) as typeof fetch,
  },
});
const past = pastChats(supabase, "anna", "now");
const search = (words: string) =>
  past.tools.searchPastChats.execute({ words }) as Promise<{ found: { userWrote: string }[] }>;

test("the titles are the user's own earlier chats, newest first", async () => {
  const titles = await past.titles();
  expect(titles).toContain(
    "- 2027-01-02, with Jesus: A hard week at work\n- 2026-12-01, with Jesus: My sister\n",
  );
  expect(titles).not.toMatch(/Ben|Deleted|Open chat/);
  expect(await pastChats(supabase, "someone new", "now").titles()).toBe("");
});

test("a search finds only what this user wrote, in chats that are not deleted", async () => {
  expect(await search("boss work")).toEqual({
    found: [
      { date: "2027-01-02", chat: "A hard week at work", userWrote: "My boss shouts at me." },
    ],
  } as object as Awaited<ReturnType<typeof search>>);
  const { found } = await search("");
  expect(found.map(({ userWrote }) => userWrote.slice(0, 9))).toEqual(["My boss s", "My sister"]);
  expect(found[1]!.userWrote.length).toBeLessThan(310);
});

test("words from the model cannot change the filter", async () => {
  await search("boss*,user_id.eq.ben),or=(role a% sister");
  const filter = asked[0]!.searchParams;
  expect(filter.get("user_id")).toBe("eq.anna");
  const words = ["boss", "user", "id", "eq", "ben"];
  expect(filter.getAll("or")).toEqual([`(${words.map((w) => `content.ilike.*${w}*`).join()})`]);
});

test("without the earlier chats the answer still comes, and no words reach the log", async () => {
  fails = true;
  expect(await past.titles()).toBe("");
  expect(await search("divorce")).toMatchObject({ error: true });
  expect(logged.join()).toContain("searchPastChats");
  expect(logged.join()).not.toContain("divorce");
});
