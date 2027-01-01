import { PRIVATE_HOSTS } from "./openrouter";

const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const MAX_TRIES = 3;

type Message = { role: "system" | "user" | "assistant"; content: string };

export type ModelRequest = {
  model: string;
  messages: Message[];
  max_tokens: number;
  temperature: number;
  provider?: { order: string[] };
  reasoning?: { enabled: boolean };
};

export async function askModel(request: ModelRequest, signal?: AbortSignal): Promise<Response> {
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
