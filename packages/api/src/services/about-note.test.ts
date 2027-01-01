import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { answerFromTables, type Row, type Tables } from "../../evals/fake-db";

Object.assign(process.env, { SUPABASE_URL: "http://supabase.test", SUPABASE_ANON_KEY: "anon" });
const { app } = await import("../app");

const OPEN_CHAT = "3f0c1b52-7c0e-4f6e-9a55-0d6b6a1c9e11";
const OLD = "2026-12-30T00:00:00.000Z";
const NEW = "2026-12-31T00:00:00.000Z";
let tables: Tables;
let anna: Row;
let written: string | null = "You have a sister, Lena.";
let duringTheModel: () => unknown;
let before: (request: string) => unknown;
let toModel: string[] = [];

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string, init?: RequestInit) => {
  const url = new URL(input);
  if (url.pathname === "/auth/v1/user") return Response.json({ id: "anna" });
  if (url.host === "supabase.test") {
    await before(`${init?.method ?? "GET"} ${url.pathname.split("/").pop()}`);
    return answerFromTables(tables, url, init);
  }
  toModel.push(init?.body as string);
  if (JSON.parse(init!.body as string).stream)
    return new Response('data: {"choices":[{"finish_reason":"stop"}]}\n\n');
  await duringTheModel();
  return Response.json({ choices: [{ message: { content: written } }] });
}) as typeof fetch;
const logs = (["log", "error"] as const).map((level) =>
  spyOn(console, level).mockImplementation(() => {}),
);
afterAll(() => {
  globalThis.fetch = realFetch;
  for (const log of logs) log.mockRestore();
});

beforeEach(() => {
  const message = (
    conversation_id: string,
    user_id: string,
    content: string,
    timestamp: string,
  ) => ({
    ...{ id: content, conversation_id, user_id, content, timestamp, role: "user" },
  });
  anna = { id: "anna", preferences: {}, about_note: null, about_note_at: null };
  tables = {
    users: [anna, { id: "ben", preferences: {}, about_note: "Ben's note", about_note_at: OLD }],
    figures: [{ id: 1, slug: "jesus", display_name: "Jesus", is_active: true }],
    conversations: [
      { id: OPEN_CHAT, user_id: "anna", is_deleted: false, figure_id: 1 },
      { id: "gone", user_id: "anna", is_deleted: true, figure_id: 1 },
      { id: "his", user_id: "ben", is_deleted: false, figure_id: 1 },
    ],
    messages: [
      message(OPEN_CHAT, "anna", "old words", OLD),
      message(OPEN_CHAT, "anna", "new words", NEW),
      { ...message(OPEN_CHAT, "anna", "an answer", NEW), role: "assistant" },
      message("gone", "anna", "deleted words", NEW),
      message("his", "ben", "words of ben", NEW),
    ],
  };
  written = "You have a sister, Lena.";
  duringTheModel = () => {};
  before = () => {};
  toModel = [];
});

const call = async (method: string, path: string, body?: object) => {
  const res = await app.handle(
    new Request(`http://api.test${path}`, {
      method,
      headers: { Authorization: "Bearer a", "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    }),
  );
  return res.text();
};
const refresh = async () => JSON.parse(await call("POST", "/users/me/note"));
const change = (body: object) => call("PATCH", "/users/me", body);
const read = () => JSON.parse(JSON.parse(toModel.at(-1)!).messages[1].content);

test("the note is written from the user's own messages, then only from new ones", async () => {
  expect((await refresh()).data).toEqual({ changed: true });
  expect(read().newMessages.map(({ content }: Row) => content)).toEqual(["old words", "new words"]);
  expect(anna.about_note).toBe(written);
  expect(tables.users![1]!.about_note).toBe("Ben's note");

  expect((await refresh()).data).toEqual({ changed: false });
  expect(toModel).toHaveLength(1);

  anna.about_note_at = OLD;
  await refresh();
  expect(read()).toMatchObject({ oldNote: written, newMessages: [{ content: "new words" }] });
});

test("nothing to keep gives an empty note, and no answer leaves the old one", async () => {
  written = "NOTHING";
  await refresh();
  expect(anna.about_note).toBe("");
  await refresh();
  expect(toModel).toHaveLength(1);

  Object.assign(anna, { about_note: "Old note", about_note_at: OLD });
  written = null;
  expect((await refresh()).success).toBe(false);
  expect(anna).toMatchObject({ about_note: "Old note", about_note_at: OLD });
});

test("no note for a child, with memory off, or when the note is switched off", async () => {
  for (const preferences of [{ age_group: "child" }, { memory: "off" }]) {
    Object.assign(anna, { about_note: "Old note", about_note_at: OLD });
    await change({ preferences, first_name: "Anna" });
    expect(anna).toMatchObject({ about_note: null, preferences, first_name: "Anna" });
    await refresh();
    // What they wrote in that time stays out also later.
    await change({ preferences: { memory: "on" } });
    await refresh();
  }
  anna.preferences = {};
  process.env.ABOUT_NOTE = "off";
  await refresh();
  delete process.env.ABOUT_NOTE;
  expect(toModel).toHaveLength(0);
});

test("a deleted note does not come back from older messages", async () => {
  await refresh();
  await change({ preferences: { tone: "warm" } });
  expect(anna).toMatchObject({ about_note: written, preferences: { tone: "warm" } });
  await change({ about_note: null });
  expect(anna).toMatchObject({ about_note: null, preferences: { tone: "warm" } });
  await refresh();
  expect(toModel).toHaveLength(1);

  await change({ preferences: { tone: "formal" } }); // An old copy, without the time of the delete.
  await refresh();
  expect(toModel).toHaveLength(1);
});

test("after a chat is deleted the note is written again without it", async () => {
  Object.assign(anna, { about_note: "From a chat that goes", about_note_at: NEW });
  tables.conversations!.push({ id: "other", user_id: "anna", is_deleted: false });
  await call("DELETE", "/conversations/other");
  expect(anna.about_note).toBeNull();
  await refresh();
  expect(read()).toMatchObject({
    oldNote: "",
    newMessages: [{ content: "old words" }, { content: "new words" }],
  });
});

test("a note that is being written is not saved after a delete or a switch off", async () => {
  for (const meanwhile of [
    () => change({ about_note: null }),
    () => change({ preferences: { memory: "off" } }),
    () => call("DELETE", `/conversations/${OPEN_CHAT}`),
  ]) {
    Object.assign(anna, { preferences: {}, about_note: null, about_note_at: null });
    duringTheModel = meanwhile;
    expect((await refresh()).data).toEqual({ changed: false });
    expect(anna.about_note).toBeNull();
  }
  expect(toModel).toHaveLength(3);
});

test("a chat is not deleted when its note cannot be", async () => {
  before = (request) => {
    if (request === "PATCH users") throw new TypeError("network");
  };
  await call("DELETE", `/conversations/${OPEN_CHAT}`);
  expect(tables.conversations![0]!.is_deleted).toBe(false);
});

/** Runs it once, just before the API sends this request to the database. */
const justBefore = (wanted: string, run: () => unknown) => {
  before = async (request) => {
    if (request !== wanted) return;
    before = () => {};
    return run();
  };
};

test("a note from before a delete is not saved over the one that came after it", async () => {
  duringTheModel = async () => {
    duringTheModel = () => {};
    await call("DELETE", `/conversations/${OPEN_CHAT}`);
    tables.messages!.push({ ...tables.messages![1]!, id: "b", conversation_id: "b" });
    tables.conversations!.push({ id: "b", user_id: "anna", is_deleted: false });
    written = "From the chat that is left";
    await refresh();
    written = "From the deleted chat";
  };
  await refresh();
  expect(anna.about_note).toBe("From the chat that is left");
});

test("a note that is saved while its chat is being deleted goes too", async () => {
  justBefore("PATCH conversations", async () => {
    await refresh();
    justBefore("PATCH users", () => {
      throw new TypeError("network"); // Once: the API tries again.
    });
  });
  await call("DELETE", `/conversations/${OPEN_CHAT}`);
  expect(toModel).toHaveLength(1);
  expect(anna.about_note).toBeNull();
});

test("a choice from an old copy does not take back a delete or a switch off", async () => {
  justBefore("PATCH users", () => change({ about_note: null }));
  await change({ preferences: { tone: "warm" } });
  expect(anna.preferences).toEqual({ tone: "warm", memory_from: anna.about_note_at });

  await change({ preferences: { memory: "off" } });
  await change({ preferences: { memory: "on" } });
  expect(anna.preferences).not.toHaveProperty("memory", "on");
  justBefore("PATCH users", () => change({ preferences: { memory: "off" } }));
  await change({ preferences: { tone: "formal" } });
  expect(anna.preferences).toMatchObject({ memory: "off", tone: "formal" });
});

test("the chat knows the note, but not for a child, with memory off or switched off", async () => {
  const knows = async (preferences: object) => {
    Object.assign(anna, { preferences, about_note: "You have a sister, Lena." });
    await call("POST", "/chats/converse", { conversationId: OPEN_CHAT, message: "Hello" });
    return toModel.at(-1)!.includes("Lena");
  };
  expect(await knows({})).toBe(true);
  expect(await knows({ age_group: "child" })).toBe(false);
  expect(await knows({ memory: "off" })).toBe(false);
  process.env.ABOUT_NOTE = "off";
  expect(await knows({})).toBe(false);
  delete process.env.ABOUT_NOTE;
});
