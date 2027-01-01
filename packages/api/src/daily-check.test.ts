import { afterEach, expect, test } from "bun:test";
import { app } from "./app";
import { findProblems } from "./daily-check";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Preflights go to the real app, the model is a stand-in. */
function setUp(answer: () => Response, preflight = (req: Request) => app.handle(req)) {
  globalThis.fetch = (async (url: string, init: RequestInit) =>
    url.startsWith("https://openrouter.ai/")
      ? answer()
      : preflight(new Request(url, init))) as unknown as typeof fetch;
}
const words = (content: string) => () => Response.json({ choices: [{ message: { content } }] });

test("finds no problem when the model answers and the app allows User-Agent", async () => {
  setUp(words("Moses led Israel out of Egypt."));
  expect(await findProblems()).toEqual([]);
});

test("reports a refused model key", async () => {
  setUp(() => new Response(null, { status: 401 }));
  expect(await findProblems()).toEqual(["AI answer: Model answered 401"]);
});

test("reports an answer without words", async () => {
  setUp(words(" "));
  expect(await findProblems()).toEqual(["AI answer: The model sent no words"]);
});

test("reports each chat route that does not allow User-Agent", async () => {
  setUp(words("Moses."), async (req) => {
    const res = await app.handle(req);
    res.headers.set("access-control-allow-headers", "Content-Type, Authorization");
    return res;
  });
  const problems = await findProblems();
  expect(problems.map((line) => line.split(":")[0])).toEqual(["/public/chat", "/chats/converse"]);
});
