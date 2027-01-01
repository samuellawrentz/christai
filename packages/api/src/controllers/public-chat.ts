import { isPerson, PEOPLE } from "@christianai/shared/constants/people";
import { type Elysia, t } from "elysia";
import { log } from "../libs/logger";
import { streamAnswer } from "../libs/model";
import { pack, sign, unpack } from "../services/first-chat";
import { buildSystemPrompt } from "../services/prompt-builder";
import { createBibleTools } from "../tools";
import { ANSWER_SETTINGS, MAX_STEPS } from "./chats";

const FREE_MESSAGES = 2;
const MONTH_SECONDS = 2_592_000;

type Counter = {
  getByName(name: string): { fetch(url: string, init: RequestInit): Promise<Response> };
};

async function isHuman(token: string) {
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: process.env.TURNSTILE_SECRET_KEY, response: token }),
  });
  const check = (await res.json()) as { success: boolean; "error-codes"?: string[] };
  if (check["error-codes"]?.includes("invalid-input-secret")) throw new Error("Wrong secret");
  return check.success;
}

/** One home has one IPv6 network: the first four of the eight groups of its addresses. */
function networkOf(ip: string) {
  if (!ip.includes(":")) return ip;
  const [start = [], end = []] = ip.split("::").map((part) => part.split(":"));
  const zeros = Array(8 - start.length - end.length).fill("0");
  return [...start, ...zeros, ...end].slice(0, 4).join(":");
}

async function count(request: Request) {
  const { env } = (await import("cloudflare:workers")) as unknown as { env: { COUNTER: Counter } };
  const network = networkOf(request.headers.get("CF-Connecting-IP") ?? "");
  const body = await sign(`address ${new Date().toISOString().slice(0, 10)} ${network}`);
  const res = await env.COUNTER.getByName("all").fetch("https://counter", { method: "POST", body });
  return res.text();
}

/** The app reads the reason and shows the visitor what to do. */
const refuse = (reason: "sign-in" | "day" | "busy" | "check" | "off", status: number) =>
  new Response(reason, { status });

/** Two messages for a visitor without an account. Nothing of them is saved or logged. */
export const publicChat = (app: Elysia) =>
  app.post(
    "/public/chat",
    async ({ request, body }) => {
      const key = process.env.PUBLIC_OPENROUTER_API_KEY;
      if (!key || !process.env.TURNSTILE_SECRET_KEY) return refuse("off", 503);

      const { slug, message, before, token } = body;
      const earlier = before && (await unpack(before.chat, before.proof));
      if (!isPerson(slug) || earlier === null || (earlier && earlier.slug !== slug)) {
        return refuse("check", 400);
      }
      const messages = earlier?.messages ?? [];

      // Not signed: changing it gives no more than deleting it, and the counter limits both.
      const cookie = request.headers.get("Cookie")?.match(/\bfirst_messages=(\d+)/)?.[1];
      const used = Math.max(Number(cookie ?? 0), messages.length / 2);
      if (used >= FREE_MESSAGES) return refuse("sign-in", 403);

      try {
        if (!(await isHuman(token))) return refuse("check", 403);
        const verdict = await count(request);
        if (verdict === "day") return refuse("day", 429);
        if (verdict === "address") return refuse("sign-in", 429);
        if (verdict !== "ok") return refuse("busy", 429);
      } catch (error) {
        log.chat.error("Visitor check did not work", { error: String(error) });
        return refuse("busy", 503);
      }

      const question = { role: "user" as const, content: message };
      const answer = streamAnswer({
        key,
        abort: new AbortController(),
        request: {
          ...ANSWER_SETTINGS,
          max_tokens: 600,
          messages: [
            { role: "system", content: buildSystemPrompt(slug, PEOPLE[slug], "") },
            ...messages,
            question,
          ],
        },
        tools: createBibleTools(),
        maxSteps: MAX_STEPS,
        onError: (error) => log.chat.error("Visitor answer broke off", { error: String(error) }),
        async onFinish({ text, tokens, steps }) {
          log.chat.info("Visitor answer completed", { tokens, steps });
          if (!text) return;
          return pack({
            slug,
            messages: [...messages, question, { role: "assistant", content: text }],
          });
        },
      });
      answer.headers.append(
        "Set-Cookie",
        `first_messages=${used + 1}; Max-Age=${MONTH_SECONDS}; Path=/public; HttpOnly; Secure; SameSite=Lax`,
      );
      return answer;
    },
    {
      body: t.Object({
        slug: t.String({ maxLength: 40 }),
        message: t.String({ minLength: 1, maxLength: 1000 }),
        before: t.Optional(
          t.Object({ chat: t.String({ maxLength: 50_000 }), proof: t.String({ maxLength: 64 }) }),
        ),
        token: t.String({ minLength: 1, maxLength: 2048 }),
      }),
    },
  );
