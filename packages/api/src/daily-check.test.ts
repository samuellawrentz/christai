import { afterAll, beforeEach, expect, test } from "bun:test";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";

const { app } = await import("./app");
const { default: worker } = await import("./worker");

const words = (content: string) => () => Response.json({ choices: [{ message: { content } }] });
let answer: () => Response;
let preflight: (req: Request) => Promise<Response>;
let mails: { to: string; text: string }[];

const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit) =>
  new URL(url).hostname === "openrouter.ai"
    ? answer()
    : preflight(new Request(url, init))) as unknown as typeof fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});
beforeEach(() => {
  answer = words("Moses led Israel out of Egypt.");
  preflight = (req) => app.handle(req);
  mails = [];
});

const runCheck = () =>
  worker.scheduled(null, {
    ALERT_EMAIL: "owner@example.com",
    EMAIL: { send: async (mail) => mails.push(mail) },
  });

test("sends no mail when the model answers and the app allows User-Agent", async () => {
  await runCheck();
  expect(mails).toEqual([]);
});

test("mails a refused model key", async () => {
  answer = () => new Response(null, { status: 401 });
  await runCheck();
  expect(mails).toMatchObject([{ to: "owner@example.com", text: "AI answer: Model answered 401" }]);
});

test("mails an answer without words", async () => {
  answer = words(" ");
  await runCheck();
  expect(mails).toMatchObject([{ text: "AI answer: The model sent no words" }]);
});

test("mails each chat route that does not allow User-Agent", async () => {
  preflight = async (req) => {
    const res = await app.handle(req);
    res.headers.set("access-control-allow-headers", "Content-Type, Authorization");
    return res;
  };
  await runCheck();
  expect(mails).toHaveLength(1);
  expect(mails[0]?.text).toMatch(/^\/public\/chat: .*\n\/chats\/converse: .*$/);
});
