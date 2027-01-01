import { PRIVATE_HOSTS } from "./openrouter";

const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const MAX_TRIES = 3;
const SEND_EVERY_MS = 100;
const READ_BYTES = 3000;

type Message = { role: "system" | "user" | "assistant"; content: string };

export type ModelRequest = {
  model: string;
  messages: Message[];
  max_tokens: number;
  temperature: number;
  provider?: { order: string[] };
  reasoning?: { enabled: boolean };
};

type Chunk = {
  error?: { message?: string };
  usage?: { total_tokens?: number };
  choices?: {
    finish_reason?: string | null;
    delta?: { content?: string | null };
  }[];
};

export async function askModel(
  request: ModelRequest & { stream?: boolean },
  signal?: AbortSignal,
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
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

/** Reads one model answer. Words go to `onText` in groups, because each event costs CPU time. */
async function readAnswer(res: Response, onText: (words: string) => void) {
  const decoder = new TextDecoder();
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
  };
  const send = () => {
    if (text.length === sent) return;
    onText(text.slice(sent));
    sent = text.length;
    sentAt = Date.now();
  };

  for await (const bytes of readPieces(res.body!, () => !!text)) {
    rest += decoder.decode(bytes, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    try {
      lines.forEach(read);
    } catch (error) {
      send(); // The words before the error are still worth showing.
      throw error;
    }
    if (Date.now() - sentAt >= SEND_EVERY_MS) send();
  }
  read(rest);
  send();
  if (!finished) throw new Error("Model answer was cut off");
  return { text, tokens };
}

/**
 * Streams an answer in the format that `useChat` in the app reads.
 * Does by hand what `streamText` of the AI SDK does: the SDK needs several times the CPU time
 * that a free Cloudflare Worker has for one request.
 */
export function streamAnswer(options: {
  request: ModelRequest;
  abort: AbortController;
  onFinish: (answer: { text: string; tokens?: number }) => Promise<void>;
  onError: (error: unknown) => void;
}): Response {
  const { request, abort } = options;
  const encoder = new TextEncoder();
  const answer = async (send: (event: object) => void) => {
    const id = "text";
    const res = await askModel({ ...request, stream: true }, abort.signal);
    // The app shows that it waits until "text-start", so that goes out with the first words.
    let started = false;
    const { text, tokens } = await readAnswer(res, (delta) => {
      if (!started) send({ type: "text-start", id });
      started = true;
      send({ type: "text-delta", id, delta });
    });
    if (started) send({ type: "text-end", id });
    await options.onFinish({ text: text.trim(), tokens });
  };

  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      const send = (event: object) =>
        out.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      try {
        send({ type: "start" });
        await answer(send);
        send({ type: "finish", finishReason: "stop" });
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
