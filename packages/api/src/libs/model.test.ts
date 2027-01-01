import { afterEach, expect, test } from "bun:test";
import { parseJsonEventStream, readUIMessageStream, uiMessageChunkSchema } from "ai";
import { askModel, streamAnswer } from "./model";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const chunk = (content: string, finish_reason: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason }] })}\n\n`;

function answerFrom(
  pieces: Uint8Array[],
  onFinish = async (_: { text: string }) => {},
  abort = new AbortController(),
) {
  globalThis.fetch = (async (_: string, init: RequestInit) =>
    new Response(
      new ReadableStream({
        start(out) {
          for (const piece of pieces) out.enqueue(piece);
          if (pieces.length) out.close();
          init.signal!.addEventListener("abort", () => out.error(init.signal!.reason));
        },
      }),
    )) as unknown as typeof fetch;
  return streamAnswer({
    request: { model: "m", messages: [], max_tokens: 1, temperature: 0 },
    tools: {},
    maxSteps: 1,
    abort,
    onFinish,
    onError: (error) => {
      throw error;
    },
  });
}

test("the app's own reader gets every word, also when letters are cut between pieces", async () => {
  const sent = `: OPENROUTER PROCESSING\n\n${chunk("Peace é")}${chunk(" 🕊 be")}${chunk(" with you", "stop")}data: [DONE]\n\n`;
  const bytes = Array.from(new TextEncoder().encode(sent), (byte) => new Uint8Array([byte]));
  let saved = "";
  const res = answerFrom(bytes, async ({ text }) => {
    saved = text;
  });

  const chunks = parseJsonEventStream({
    stream: res.body!,
    schema: uiMessageChunkSchema,
  }).pipeThrough(
    new TransformStream({
      transform(part, out) {
        if (!part.success) throw part.error;
        out.enqueue(part.value);
      },
    }),
  );
  let shown = "";
  for await (const message of readUIMessageStream({ stream: chunks })) {
    shown = message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
  }
  expect(shown).toBe("Peace é 🕊 be with you");
  expect(saved).toBe(shown);
});

test("a reader of a stopped answer does not wait forever", async () => {
  const abort = new AbortController();
  const res = answerFrom([], undefined, abort);
  abort.abort(new Error("stopped"));
  await expect(res.text()).rejects.toThrow("stopped");
});

test("a busy model is asked again, a refused request is not", async () => {
  const request = { model: "m", messages: [], max_tokens: 1, temperature: 0 };
  const statuses = [503, 200, 400, 200];
  globalThis.fetch = (async () =>
    new Response(null, { status: statuses.shift() })) as unknown as typeof fetch;

  expect((await askModel(request)).status).toBe(200);
  await expect(askModel(request)).rejects.toThrow("400");
  expect(statuses).toEqual([200]);
});
