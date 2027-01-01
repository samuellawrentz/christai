import { afterEach, expect, test } from "bun:test";
import { parseJsonEventStream, readUIMessageStream, uiMessageChunkSchema } from "ai";
import { askModel, streamAnswer } from "./model";

const realFetch = globalThis.fetch;
let errors: string[] = [];
afterEach(() => {
  globalThis.fetch = realFetch;
  errors = [];
});

const request = { model: "m", messages: [], max_tokens: 1, temperature: 0 };
const chunk = (content: string, finish_reason: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason }] })}\n\n`;

function answerFrom(
  pieces: Uint8Array[] | ReadableStream,
  onFinish = async (_: { text: string }) => {},
  abort = new AbortController(),
) {
  globalThis.fetch = (async (_: string, init: RequestInit) =>
    new Response(
      pieces instanceof ReadableStream
        ? pieces
        : new ReadableStream({
            type: "bytes",
            start(out: ReadableByteStreamController) {
              for (const piece of pieces) out.enqueue(piece.slice());
              if (pieces.length) out.close();
              else init.signal!.addEventListener("abort", () => out.error(init.signal!.reason));
            },
          } as object),
    )) as unknown as typeof fetch;
  return streamAnswer({
    request,
    tools: {},
    maxSteps: 1,
    abort,
    onFinish,
    onError: (error) => {
      errors.push(String(error));
    },
  });
}

const sent = `: OPENROUTER PROCESSING\n\n${chunk("Peace é")}${chunk(" 🕊 be")}${chunk(" with you", "stop")}data: [DONE]\n\n`;
const singleBytes = Array.from(new TextEncoder().encode(sent), (byte) => new Uint8Array([byte]));

/** What the app shows, read with the app's own library. */
async function shownBy(res: Response) {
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
  return shown;
}

test("the app gets every word, also when letters are cut between pieces", async () => {
  let saved = "";
  const res = answerFrom(singleBytes, async ({ text }) => {
    saved = text;
  });
  expect(await shownBy(res)).toBe("Peace é 🕊 be with you");
  expect(saved).toBe("Peace é 🕊 be with you");
  expect(errors).toEqual([]);
});

test("the Cloudflare way of reading gets every word too", async () => {
  const reader = ReadableStreamBYOBReader.prototype as ReadableStreamBYOBReader & {
    readAtLeast?: (bytes: number, view: Uint8Array<ArrayBuffer>) => Promise<object>;
  };
  const asked: number[] = [];
  reader.readAtLeast = async function (bytes, view) {
    asked.push(bytes);
    const all: number[] = [];
    while (all.length < bytes) {
      const { done, value } = await this.read(new Uint8Array(view.length));
      if (done) return { done: !all.length, value: new Uint8Array(all) };
      all.push(...value);
    }
    return { done: false, value: new Uint8Array(all) };
  };
  try {
    expect(await shownBy(answerFrom(singleBytes))).toBe("Peace é 🕊 be with you");
    expect(asked).toContain(3000);
  } finally {
    delete reader.readAtLeast;
  }
});

test("an answer that breaks off shows its words and an error, and is not finished", async () => {
  const failed = { error: { message: "down" }, choices: [{ finish_reason: "error" }] };
  for (const [end, error] of [
    ["", "Error: Model answer was cut off"],
    [`data: ${JSON.stringify(failed)}\n\n`, "Error: down"],
  ] as const) {
    let finished = false;
    const res = answerFrom([new TextEncoder().encode(chunk("Half an") + end)], async () => {
      finished = true;
    });
    const body = await res.text();
    expect(body).toContain('"delta":"Half an"');
    expect(body).toContain('"type":"error"');
    expect(errors.pop()).toBe(error);
    expect(finished).toBe(false);
  }
});

test("words that wait to be sent are shown when the connection breaks", async () => {
  const pieces = [chunk("Half"), chunk(" an"), chunk(" answer") + 'data: {"cho'];
  const body = new ReadableStream({
    pull(out) {
      const piece = pieces.shift();
      if (piece) out.enqueue(new TextEncoder().encode(piece));
      else out.error(new Error("connection lost"));
    },
  });
  const shown = (await answerFrom(body).text()).matchAll(/"delta":"([^"]*)"/g);
  expect(Array.from(shown, ([, words]) => words).join("")).toBe("Half an answer");
  expect(errors).toEqual(["Error: connection lost"]);
});

test("a reader of a stopped answer does not wait forever", async () => {
  const abort = new AbortController();
  const res = answerFrom([], undefined, abort);
  abort.abort(new Error("stopped"));
  await expect(res.text()).rejects.toThrow("stopped");
});

/** A model that says something and looks up a verse in every step until it may not. */
function answerWithTools(...pieces: [index: number, id: string, input: string][]) {
  const asked: { messages: object[]; tool_choice: string }[] = [];
  const looked: unknown[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    asked.push(body);
    if (body.tool_choice === "none") return new Response(chunk("Peace.", "stop"));
    const calls = pieces.map(([index, id, input]) => {
      const call = { index, id, function: { name: id && "verse", arguments: input } };
      return `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [call] } }] })}\n\n`;
    });
    return new Response(chunk("Let me look.") + calls.join("") + chunk("", "tool_calls"));
  }) as unknown as typeof fetch;
  let saved = "";
  const res = streamAnswer({
    request,
    tools: {
      verse: {
        description: "",
        parameters: { required: ["reference"] },
        execute: async (input) => {
          looked.push(input);
          // The first lookup ends last.
          if (input.reference === "John 3:16") await Bun.sleep(5);
          return { text: `Text of ${input.reference}` };
        },
      },
    },
    maxSteps: 2,
    abort: new AbortController(),
    onFinish: async ({ text }) => {
      saved = text;
    },
    onError: (error) => {
      errors.push(String(error));
    },
  });
  return { res, asked, looked, saved: () => saved };
}

test("a verse lookup goes back to the model, and the words of each step stay", async () => {
  const { res, asked, looked, saved } = answerWithTools(
    [0, "c", '{"refer'],
    [0, "", 'ence":"John 3:16"}'],
  );
  expect(await shownBy(res)).toBe("Let me look.Peace.");
  expect(saved()).toBe("Let me look.\n\nPeace.");
  expect(looked).toEqual([{ reference: "John 3:16" }]);
  expect(asked.map((request) => request.tool_choice)).toEqual(["auto", "none"]);
  const call = { name: "verse", arguments: '{"reference":"John 3:16"}' };
  expect(asked[1]!.messages).toEqual([
    {
      role: "assistant",
      content: "Let me look.",
      tool_calls: [{ id: "c", type: "function", function: call }],
    },
    { role: "tool", tool_call_id: "c", content: '{"text":"Text of John 3:16"}' },
    { role: "system", content: expect.stringContaining("Write only what comes next") },
  ]);
});

test("two lookups in one step each get their own verse", async () => {
  const { res, asked, looked } = answerWithTools(
    [0, "a", '{"reference":'],
    [1, "b", '{"reference":"Psalm'],
    [0, "", '"John 3:16"}'],
    [1, "", ' 23:1"}'],
  );
  expect(await shownBy(res)).toBe("Let me look.Peace.");
  expect(looked).toEqual([{ reference: "John 3:16" }, { reference: "Psalm 23:1" }]);
  expect(asked[1]!.messages.slice(1, 3)).toEqual([
    { role: "tool", tool_call_id: "a", content: '{"text":"Text of John 3:16"}' },
    { role: "tool", tool_call_id: "b", content: '{"text":"Text of Psalm 23:1"}' },
  ]);
});

test("broken lookup input goes back as an empty object, and the answer goes on", async () => {
  for (const input of ['{"refer', '"John 3:16"', "[]", "5", ""]) {
    const { res, asked, looked } = answerWithTools([0, "c", input]);
    expect(await shownBy(res)).toBe("Let me look.Peace.");
    expect(looked).toEqual([]);
    expect(asked[1]!.messages).toMatchObject([
      { tool_calls: [{ function: { arguments: "{}" } }] },
      { role: "tool", content: expect.stringContaining("error") },
      { role: "system" },
    ]);
  }
  expect(errors).toEqual([]);
});

test("a busy model is asked again, a refused request is not", async () => {
  const statuses = [503, 200, 400, 200];
  globalThis.fetch = (async () =>
    new Response(null, { status: statuses.shift() })) as unknown as typeof fetch;

  expect((await askModel(request)).status).toBe(200);
  await expect(askModel(request)).rejects.toThrow("400");
  expect(statuses).toEqual([200]);
});
