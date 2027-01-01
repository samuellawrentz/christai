import { afterAll, beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import { type Counts, VisitorCounter } from "../../counter/counter";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";
process.env.OPENROUTER_API_KEY = "members";

let stored: Map<string, unknown>;
let counter: VisitorCounter;
let counterFails = false;
mock.module("cloudflare:workers", () => ({
  env: {
    COUNTER: {
      getByName: () => ({
        async fetch(url: string, init: RequestInit) {
          if (counterFails) throw new Error("no more requests today");
          return counter.fetch(new Request(url, init));
        },
      }),
    },
  },
}));

let human = true;
let reply = "Peace.";
let asked: { key: string | null; messages: { role: string; content: string }[] }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const { hostname } = new URL(input);
  const body = JSON.parse(init?.body as string);
  if (hostname === "challenges.cloudflare.com") {
    const codes = body.secret === "secret" ? [] : ["invalid-input-secret"];
    return Response.json({ success: human && body.response === "t", "error-codes": codes });
  }
  if (hostname !== "openrouter.ai") throw new Error(`Unexpected request to ${hostname}`);
  asked.push({ key: new Headers(init?.headers).get("Authorization"), messages: body.messages });
  const choices = [{ index: 0, delta: { content: reply }, finish_reason: "stop" }];
  return new Response(`data: ${JSON.stringify({ choices })}\n\n`);
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
  setSystemTime();
});

const { app } = await import("../app");

type Before = { chat: string; proof: string };
const write = (
  message: string,
  { ip = "1.1.1.1", cookie = "", ...rest }: { ip?: string; cookie?: string; before?: Before } = {},
) =>
  app.handle(
    new Request("http://api.test/public/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip, Cookie: cookie },
      body: JSON.stringify({ slug: "jesus", message, token: "t", ...rest }),
    }),
  );
const readEnd = async (res: Response): Promise<Before> => {
  const line = (await res.text()).split("\n").find((text) => text.includes('"finish"'));
  return JSON.parse(line!.slice(6)).messageMetadata;
};
const cookieOf = (res: Response) => res.headers.get("Set-Cookie")!.split(";")[0]!;
const refusal = async (res: Promise<Response>) => (await res).text();

beforeEach(() => {
  process.env.PUBLIC_OPENROUTER_API_KEY = "visitors";
  process.env.TURNSTILE_SECRET_KEY = "secret";
  setSystemTime(new Date("2027-01-02T10:00:00Z"));
  stored = new Map();
  const storage = {
    get: async (key: string) => stored.get(key) as never,
    put: async (key: string, value: unknown) => void stored.set(key, value),
    setAlarm: async () => {},
  };
  counter = new VisitorCounter({ storage });
  counterFails = false;
  human = true;
  reply = "Peace.";
  asked = [];
});

test("a visitor gets two answers on the visitors' key, then has to sign in", async () => {
  const first = await write("I feel alone.");
  const cookie = cookieOf(first);
  const before = await readEnd(first);
  const second = await write("Why?", { cookie, before });
  const both = await readEnd(second);

  expect(asked.map(({ key }) => key)).toEqual(["Bearer visitors", "Bearer visitors"]);
  expect(asked[1]?.messages.slice(1)).toEqual([
    { role: "user", content: "I feel alone." },
    { role: "assistant", content: "Peace." },
    { role: "user", content: "Why?" },
  ]);
  expect(await refusal(write("And?", { cookie: cookieOf(second) }))).toBe("sign-in");
  expect(await refusal(write("And?", { before: both }))).toBe("sign-in");
  expect(asked).toHaveLength(2);
});

test("a changed chat is refused, and so is one with another person", async () => {
  const before = await readEnd(await write("Hello"));
  const changed = { ...before, chat: before.chat.replace("Peace", "War") };
  expect(await refusal(write("Why?", { before: changed }))).toBe("check");
  const toMoses = { before, slug: "moses" };
  expect(await refusal(write("Why?", toMoses))).toBe("check");
  expect(asked).toHaveLength(1);
});

test("a script does not use up the day's amount", async () => {
  human = false;
  expect(await refusal(write("Hello"))).toBe("check");
  expect(stored.size).toBe(0);
  expect(asked).toEqual([]);
});

test("the counter's limits reach the visitor", async () => {
  for (const [verdict, reason] of [
    ["address", "sign-in"],
    ["busy", "busy"],
    ["day", "day"],
  ]) {
    counter.fetch = async () => new Response(verdict);
    expect(await refusal(write("Hello"))).toBe(reason!);
  }
  expect(asked).toEqual([]);
});

test("all IPv6 addresses of one home count as one", async () => {
  const home = ["2001:0:0:1::5", "2001::1:2:3:4:5", "2001:0:0:1:a:b:c:d"];
  for (const ip of [...home, "2001:0:0:2::5"]) await write("Hello", { ip });
  expect(Object.values((stored.get("counts") as Counts).byAddress)).toEqual([3, 1]);
});

test("the address reaches the counter only in a scrambled form", async () => {
  await write("Hello", { ip: "9.8.7.6" });
  expect(stored.size).toBe(1);
  expect(JSON.stringify([...stored.values()])).not.toContain("9.8.7.6");
});

test("without the keys or the counter nobody gets an answer", async () => {
  counterFails = true;
  expect(await refusal(write("Hello"))).toBe("busy");
  counterFails = false;
  process.env.TURNSTILE_SECRET_KEY = "wrong";
  expect(await refusal(write("Hello"))).toBe("busy");
  process.env.TURNSTILE_SECRET_KEY = "";
  expect(await refusal(write("Hello"))).toBe("off");
  process.env.TURNSTILE_SECRET_KEY = "secret";
  process.env.PUBLIC_OPENROUTER_API_KEY = "";
  expect(await refusal(write("Hello"))).toBe("off");
  expect(asked).toEqual([]);
});

test("an empty answer gives no chat to keep", async () => {
  reply = " ";
  expect(await readEnd(await write("Hello"))).toBeUndefined();
});

test("Safari may send the header that the chat library adds", async () => {
  for (const path of ["/public/chat", "/chats/converse"]) {
    const res = await app.handle(
      new Request(`http://api.test${path}`, {
        method: "OPTIONS",
        headers: {
          Origin: "https://app.talktojesustoday.com",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "authorization,content-type,user-agent",
        },
      }),
    );
    const allowed = res.headers.get("Access-Control-Allow-Headers")?.toLowerCase().split(", ");
    expect(allowed).toEqual(
      expect.arrayContaining(["authorization", "content-type", "user-agent"]),
    );
  }
});
