import { log } from "./logger";

const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const MAX_TRIES = 3;
const SEND_EVERY_MS = 100;
const READ_BYTES = 3000;

/** Chats are personal: only hosts that neither keep prompts nor train on them. */
const PRIVATE_HOSTS = { data_collection: "deny", zdr: true };

/** Without this the model often starts again after a lookup, and the person reads the same verse twice. */
const GO_ON: Message = {
  role: "system",
  content:
    "The person already reads what you wrote in this reply before the lookup, but they do not see what it found. Write only what comes next: use what helps from it, a Bible text with book, chapter and verse, then finish. If it found nothing, do not quote or tell it from memory. No second greeting. Never write again a sentence, a picture or a verse that is already in this reply. You may quote a verse from an earlier reply again.",
};

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type Message =
  | { role: "system" | "user" | "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type ModelRequest = {
  model: string;
  messages: Message[];
  max_tokens: number;
  temperature: number;
  provider?: { order: string[] };
  reasoning?: { enabled: boolean };
};

export type ChatTool = {
  description: string;
  parameters: { required?: string[]; [key: string]: unknown };
  // biome-ignore lint/suspicious/noExplicitAny: the model writes the input
  execute: (input: any, options?: unknown) => Promise<unknown>;
};

type Chunk = {
  error?: { message?: string };
  usage?: { total_tokens?: number };
  choices?: {
    finish_reason?: string | null;
    delta?: {
      content?: string | null;
      tool_calls?: { index: number; id?: string; function?: Partial<ToolCall["function"]> }[];
    };
  }[];
};

export async function askModel(
  request: ModelRequest & { stream?: boolean; tools?: object[]; tool_choice?: string },
  signal?: AbortSignal,
  key = process.env.OPENROUTER_API_KEY,
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ ...request, provider: { ...request.provider, ...PRIVATE_HOSTS } }),
      signal,
    }).catch((error) => {
      signal?.throwIfAborted();
      return error as Error;
    });
    if (res instanceof Response && res.ok) return res;

    const mayPass =
      res instanceof Error || [408, 409, 429].includes(res.status) || res.status >= 500;
    if (!mayPass || attempt === MAX_TRIES) {
      throw new Error(res instanceof Error ? res.message : `Model answered ${res.status}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
  }
}

type WorkerReader = ReadableStreamBYOBReader & {
  readAtLeast(bytes: number, view: Uint8Array): Promise<{ done: boolean; value?: Uint8Array }>;
};

/** On Cloudflare each read costs CPU time, so after the first words it waits for about ten more. */
async function* readPieces(body: ReadableStream<Uint8Array>, hasWords: () => boolean) {
  const isWorker =
    typeof ReadableStreamBYOBReader !== "undefined" &&
    "readAtLeast" in ReadableStreamBYOBReader.prototype;
  if (!isWorker) return yield* body;

  const reader = body.getReader({ mode: "byob" }) as WorkerReader;
  while (true) {
    const bytes = hasWords() ? READ_BYTES : 1;
    const { done, value } = await reader.readAtLeast(bytes, new Uint8Array(4 * READ_BYTES));
    if (value?.length) yield value;
    if (done) return;
  }
}

function isJsonObject(text: string) {
  try {
    const value = JSON.parse(text);
    return typeof value === "object" && !!value && !Array.isArray(value);
  } catch {
    return false;
  }
}

/** Reads one model answer. Words go to `onText` in groups, because each event costs CPU time. */
async function readAnswer(res: Response, onText: (words: string) => void) {
  const decoder = new TextDecoder();
  const calls: ToolCall[] = [];
  let text = "";
  let sent = 0;
  let sentAt = 0;
  let finished = false;
  let tokens: number | undefined;
  let rest = "";

  const read = (line: string) => {
    if (!line.startsWith("data: {")) return;
    const chunk: Chunk = JSON.parse(line.slice(6));
    const choice = chunk.choices?.[0];
    if (chunk.error || choice?.finish_reason === "error") {
      throw new Error(chunk.error?.message ?? "Model stopped with an error");
    }
    if (chunk.usage) tokens = chunk.usage.total_tokens;
    if (choice?.finish_reason) finished = true;
    if (choice?.delta?.content) text += choice.delta.content;
    for (const { index, id, function: part } of choice?.delta?.tool_calls ?? []) {
      calls[index] ??= { id: id ?? "", type: "function", function: { name: "", arguments: "" } };
      calls[index].function.name ||= part?.name ?? "";
      calls[index].function.arguments += part?.arguments ?? "";
    }
  };
  const send = () => {
    if (text.length === sent) return;
    onText(text.slice(sent));
    sent = text.length;
    sentAt = Date.now();
  };

  try {
    for await (const bytes of readPieces(res.body!, () => !!text)) {
      rest += decoder.decode(bytes, { stream: true });
      const lines = rest.split("\n");
      rest = lines.pop() ?? "";
      lines.forEach(read);
      if (Date.now() - sentAt >= SEND_EVERY_MS) send();
    }
    read(rest);
  } finally {
    send(); // Also when the answer breaks off: the words before that are still worth showing.
  }
  if (!finished) throw new Error("Model answer was cut off");
  for (const { function: fn } of calls.filter(Boolean)) {
    // Arguments go back to the model in the next step, and a host refuses broken ones.
    if (!isJsonObject(fn.arguments)) fn.arguments = "{}";
  }
  return { text, calls: calls.filter(Boolean), tokens };
}

async function runTool(tools: Record<string, ChatTool>, call: ToolCall): Promise<Message> {
  let output: unknown;
  try {
    const { parameters, execute } = tools[call.function.name]!;
    const input = JSON.parse(call.function.arguments);
    const missing = parameters.required?.find((name) => typeof input[name] !== "string");
    if (missing) throw new Error(`No ${missing}`);
    output = await execute(input);
  } catch (error) {
    log.tools.error("Tool call did not work", { tool: call.function.name, error: String(error) });
    output = { error: true, message: "This tool call did not work" };
  }
  return { role: "tool", tool_call_id: call.id, content: JSON.stringify(output) };
}

/**
 * Streams an answer in the format that `useChat` in the app reads.
 * Does by hand what `streamText` of the AI SDK does: the SDK needs several times the CPU time
 * that a free Cloudflare Worker has for one request.
 */
export function streamAnswer(options: {
  request: ModelRequest;
  /** Another OpenRouter key than the one for members. */
  key?: string;
  tools: Record<string, ChatTool>;
  maxSteps: number;
  abort: AbortController;
  /** What it returns goes to the app with the end of the answer. */
  onFinish: (answer: {
    text: string;
    tokens?: number;
    steps: number;
  }) => Promise<object | undefined | void>;
  onError: (error: unknown) => void;
}): Response {
  const { request, key, tools, maxSteps, abort } = options;
  const encoder = new TextEncoder();
  const toolList = Object.entries(tools).map(([name, { description, parameters }]) => ({
    type: "function",
    function: { name, description, parameters },
  }));

  const answer = async (send: (event: object) => void) => {
    const messages = [...request.messages];
    const texts: string[] = [];
    let tokens: number | undefined;
    let steps = 0;
    for (let goOn = true; goOn && steps < maxSteps; ) {
      steps++;
      const id = `text-${steps}`;
      send({ type: "start-step" });
      // Without "none" the model can spend every step on tools and the reply stays empty.
      const tool_choice = steps === maxSteps ? "none" : "auto";
      const res = await askModel(
        {
          ...request,
          messages: texts.length ? [...messages, GO_ON] : messages,
          tools: toolList,
          tool_choice,
          stream: true,
        },
        abort.signal,
        key,
      );
      // The app shows that it waits until "text-start", so that goes out with the first words.
      let started = false;
      const step = await readAnswer(res, (delta) => {
        if (!started) send({ type: "text-start", id });
        started = true;
        send({ type: "text-delta", id, delta });
      });
      if (started) send({ type: "text-end", id });
      send({ type: "finish-step" });
      tokens = step.tokens;
      if (step.text.trim()) texts.push(step.text.trim());
      goOn = step.calls.length > 0;
      if (goOn && steps < maxSteps) {
        messages.push({ role: "assistant", content: step.text, tool_calls: step.calls });
        messages.push(...(await Promise.all(step.calls.map((call) => runTool(tools, call)))));
      }
    }
    // The model often writes before it looks up a verse, so every step can hold words.
    return options.onFinish({ text: texts.join("\n\n"), tokens, steps });
  };

  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      const send = (event: object) =>
        out.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      try {
        send({ type: "start" });
        const messageMetadata = await answer(send);
        send({ type: "finish", finishReason: "stop", messageMetadata });
      } catch (error) {
        if (abort.signal.aborted) return out.error(error);
        options.onError(error);
        abort.abort();
        send({ type: "error", errorText: "The answer broke off" });
      }
      out.enqueue(encoder.encode("data: [DONE]\n\n"));
      out.close();
    },
    cancel: () => abort.abort(),
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "X-Accel-Buffering": "no",
      "X-Vercel-AI-UI-Message-Stream": "v1",
    },
  });
}
