import { afterAll, beforeEach, expect, test } from "bun:test";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";
process.env.OPENROUTER_API_KEY = "key";

const DB_MS = Number(process.env.FAKE_DB_MS ?? 0);
const MODEL_MS = Number(process.env.FAKE_MODEL_MS ?? 0);
const conversationId = "3f0c1b52-7c0e-4f6e-9a55-0d6b6a1c9e11";
const figure = {
  id: 1,
  slug: "jesus",
  display_name: "Jesus",
  description: "",
  is_active: true,
};
const stored = Array.from({ length: 12 }, (_, i) => ({
  role: i % 2 ? "assistant" : "user",
  content: `old ${i}`,
}));

let insertFails = false;
let inserted: { role: string; content: string }[] = [];
let modelRequest: Record<string, unknown> = {};
let sentToModel: { role: string; content: string }[] = [];
let alwaysCallsTools = false;
let reply = "Peace.";
let opening = "";
let modelStopped = false;
let historyFails = false;
let unanswered: string[] = [];
let modelWait: Promise<void> | undefined;
let writesOnWhileSaving = false;
let checkFails = false;
let breaksAfterOpening = false;
let cutOff = false;
let hostFails = false;
let modelIsFast = false;
let toolArguments = ['{"refer', 'ence":"John 3:16"}'];
let title: string | null = "t";

const json = (data: unknown, status = 200) => Response.json(data, { status });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "openrouter.ai") {
    const request = JSON.parse(init?.body as string);
    modelRequest = request;
    sentToModel = request.messages;
    const chunk = (delta: object, finish_reason: string | null) =>
      `data: ${JSON.stringify({ id: "x", choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    const words = reply;
    await modelWait;
    await Bun.sleep(MODEL_MS);
    if (breaksAfterOpening && request.messages.some((m: { role: string }) => m.role === "tool")) {
      return json({ error: { message: "bad request", code: 400 } }, 400);
    }
    if (cutOff) {
      return new Response(chunk({ role: "assistant", content: "Half an" }, null), {
        headers: { "Content-Type": "text/event-stream" },
      });
    }
    if (hostFails) {
      const failed = { error: { message: "down" }, choices: [{ finish_reason: "error" }] };
      return new Response(
        `${chunk({ role: "assistant", content: "Half an" }, null)}data: ${JSON.stringify(failed)}\n\n`,
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }
    if (!request.stream) return json({ choices: [{ message: { content: '"Rest"' } }] });
    if (insertFails && !modelIsFast) {
      return new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener("abort", () => {
          modelStopped = true;
          reject(init.signal?.reason);
        }),
      );
    }
    if (alwaysCallsTools && request.tool_choice !== "none") {
      const call = { index: 0, id: "c", type: "function" };
      const calls = toolArguments.map((part, i) =>
        chunk(
          {
            tool_calls: [
              { ...call, function: { name: i ? "" : "getBibleVerse", arguments: part } },
            ],
          },
          null,
        ),
      );
      return new Response(
        `${chunk({ role: "assistant", content: opening }, null)}${calls.join("")}${chunk({}, "tool_calls")}data: [DONE]\n\n`,
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }
    return new Response(
      `${chunk({ role: "assistant", content: words }, null)}${chunk({}, "stop")}data: [DONE]\n\n`,
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }
  if (url.hostname === "bible-api.com") return json({ reference: "John 3:16", text: "For God" });
  await Bun.sleep(DB_MS);
  const table = url.pathname.split("/").pop();
  if (table === "user") return json({ id: "u1", aud: "authenticated" });
  if (table === "users") return json({ preferences: {} });
  if (table === "figures") return json(figure);
  if (table === "conversations") {
    if (init?.method === "PATCH") title = JSON.parse(init.body as string).title;
    return json({ id: conversationId, figure_id: 1, title, figures: figure });
  }
  if (init?.method === "POST") {
    const row = JSON.parse(init.body as string);
    if (insertFails && row.role === "user") {
      await Bun.sleep(30); // fails while the model works
      return json({ message: "blocked by RLS", code: "42501" }, 403);
    }
    if (writesOnWhileSaving && row.role === "assistant") {
      writesOnWhileSaving = false;
      inserted.push({ role: "user", content: "another question" });
      return json({ message: "down" }, 500);
    }
    inserted.push(row);
    return json({ id: stored.length + unanswered.length + inserted.length });
  }
  if (historyFails) return json({ message: "down" }, 500);
  if (!title) return json([]);
  if (checkFails && url.searchParams.get("limit") === "1") return json({ message: "down" }, 500);
  const all = [
    ...stored,
    ...unanswered.map((content) => ({ role: "user", content })),
    ...inserted,
  ].map((row, i) => ({ id: i + 1, ...row }));
  const rows = url.searchParams.get("order") === "timestamp.desc" ? all.toReversed() : all;
  return json(rows.slice(0, Number(url.searchParams.get("limit"))));
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

const { app } = await import("../app");
const converse = (message = "new question") =>
  app.handle(
    new Request("http://api.test/chats/converse", {
      method: "POST",
      headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, message }),
    }),
  );

beforeEach(() => {
  unanswered = [];
  modelWait = undefined;
  writesOnWhileSaving = false;
  checkFails = false;
  insertFails = false;
  alwaysCallsTools = false;
  historyFails = false;
  breaksAfterOpening = false;
  cutOff = false;
  hostFails = false;
  modelIsFast = false;
  toolArguments = ['{"refer', 'ence":"John 3:16"}'];
  title = "t";
  modelStopped = false;
  reply = "Peace.";
  opening = "";
  inserted = [];
  sentToModel = [];
});

test("the model gets the newest 10 messages, oldest first, then the new one", async () => {
  const start = performance.now();
  const body = await (await converse()).text();
  if (DB_MS) console.log(`reply after ${Math.round(performance.now() - start)} ms`);

  expect(body).toContain("Peace.");
  expect(sentToModel.slice(1).map((m) => m.content)).toEqual([
    ...stored.slice(2).map((m) => m.content),
    "new question",
  ]);
  expect(inserted.map((m) => [m.role, m.content])).toEqual([
    ["user", "new question"],
    ["assistant", "Peace."],
  ]);
});

test("a message that cannot be saved gets an error, not a reply", async () => {
  insertFails = true;
  const res = await converse();
  expect(res.status).toBe(500);
  expect(modelStopped).toBe(true);
  expect(inserted).toEqual([]);

  modelIsFast = true;
  expect((await converse()).status).toBe(500);
  expect(inserted).toEqual([]);
});

test("the user gets words even when the model asks for a verse every time", async () => {
  alwaysCallsTools = true;
  expect(await (await converse()).text()).toContain("Peace.");
});

test("words written before a verse lookup are saved with the rest", async () => {
  alwaysCallsTools = true;
  opening = "I hear you.";
  await (await converse()).text();
  expect(inserted.at(-1)?.content).toBe("I hear you.\n\nI hear you.\n\nPeace.");
});

test("the chat only goes to hosts that do not keep or train on it", async () => {
  await (await converse()).text();
  expect(modelRequest).toMatchObject({
    provider: { data_collection: "deny", zdr: true },
    reasoning: { enabled: false },
  });
});

test("an empty reply is not saved", async () => {
  reply = " ";
  await (await converse()).text();
  expect(inserted.map((m) => m.role)).toEqual(["user"]);
});

test("without the chat history there is an error, not an answer that forgot it", async () => {
  historyFails = true;
  expect((await converse()).status).toBe(500);
  expect(sentToModel).toEqual([]);
});

test("an answer that breaks off gives an error and is not saved", async () => {
  cutOff = true;
  expect(await (await converse()).text()).toContain('"type":"error"');
  expect(inserted.map((m) => m.role)).toEqual(["user"]);

  cutOff = false;
  hostFails = true;
  expect(await (await converse()).text()).toContain('"type":"error"');
  expect(inserted.map((m) => m.role)).toEqual(["user"]);

  hostFails = false;
  alwaysCallsTools = true;
  opening = "I hear you.";
  breaksAfterOpening = true;
  expect(await (await converse()).text()).toContain('"type":"error"');
  expect(inserted.map((m) => m.role)).toEqual(["user"]);
});

test("the verse goes back to the model with the call it belongs to", async () => {
  alwaysCallsTools = true;
  await (await converse()).text();
  const call = { name: "getBibleVerse", arguments: '{"reference":"John 3:16"}' };
  expect(sentToModel.slice(-2)).toMatchObject([
    { role: "assistant", tool_calls: [{ id: "c", type: "function", function: call }] },
    { role: "tool", tool_call_id: "c", content: expect.stringContaining("For God") },
  ]);
});

test("the first answer gives the chat its title", async () => {
  title = null;
  await (await converse()).text();
  expect(title as string | null).toBe("Rest");
});

test("the app waits until there are words", async () => {
  alwaysCallsTools = true;
  const body = await (await converse()).text();
  expect(body.match(/"text-start"/g)).toHaveLength(1);
});

test("a tool call without usable input does not end the answer", async () => {
  alwaysCallsTools = true;
  toolArguments = ['{"refer'];
  expect(await (await converse()).text()).toContain("Peace.");
  expect(sentToModel.slice(-2)).toMatchObject([
    { tool_calls: [{ function: { arguments: "{}" } }] },
    { role: "tool", content: expect.stringContaining("error") },
  ]);
});

test("asking again after no answer does not save or send the question twice", async () => {
  unanswered = ["new question", "new question"];
  await (await converse()).text();
  expect(inserted.map((m) => m.role)).toEqual(["assistant"]);
  expect(sentToModel.filter((m) => m.content === "new question")).toHaveLength(1);
});

test("a new question after an unanswered one is saved and sent with it", async () => {
  unanswered = ["earlier question"];
  await (await converse()).text();
  expect(inserted.map((m) => m.role)).toEqual(["user", "assistant"]);
  expect(sentToModel.slice(-2).map((m) => m.content)).toEqual(["earlier question", "new question"]);
});

test("an answer that comes late, after the user asked again or wrote on, is not saved", async () => {
  for (const then of [
    ["new question"],
    ["another question"],
    ["another question", "new question"],
  ]) {
    inserted = [];
    let modelGoesOn = () => {};
    modelWait = new Promise((resolve) => {
      modelGoesOn = resolve;
    });
    reply = "Late.";
    const first = (await converse()).text();

    modelWait = undefined;
    reply = "In time.";
    for (const next of then) await (await converse(next)).text();
    modelGoesOn();
    await first;

    const asked = then[0] === "new question" ? [] : ["new question"];
    expect(inserted.map((m) => m.content)).toEqual([
      ...asked,
      ...then.flatMap((next) => [next, "In time."]),
    ]);
  }
});

test("an answer is not saved on the second attempt when the user wrote on meanwhile", async () => {
  writesOnWhileSaving = true;
  await (await converse()).text();
  await Bun.sleep(600);
  expect(inserted.map((m) => m.content)).toEqual(["new question", "another question"]);
});

test("the answer is saved also when the check for newer messages fails", async () => {
  checkFails = true;
  await (await converse()).text();
  expect(inserted.map((m) => m.role)).toEqual(["user", "assistant"]);
});
