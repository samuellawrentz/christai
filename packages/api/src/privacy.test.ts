import { afterAll, expect, spyOn, test } from "bun:test";
import { createBibleTools } from "./tools";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";

const logged: unknown[] = [];
const spies = (["log", "warn", "error"] as const).map((level) =>
  spyOn(console, level).mockImplementation((...args) => void logged.push(...args)),
);
const realFetch = globalThis.fetch;
afterAll(() => {
  for (const spy of spies) spy.mockRestore();
  globalThis.fetch = realFetch;
});

test("the words of a Bible search do not reach the log", async () => {
  const tools = createBibleTools();
  const replies = [
    () => Response.json({ reference: "my divorce", text: "", results: [] }),
    () => new Response(null, { status: 404 }),
    () => {
      throw new Error("network");
    },
  ];
  for (const reply of replies) {
    globalThis.fetch = (async () => reply()) as unknown as typeof fetch;
    await tools.searchBible.execute({ query: "my divorce" });
    await tools.getBibleVerse.execute({ reference: "my divorce" });
  }
  expect(logged.join()).toContain("searchBible");
  expect(logged.join()).not.toContain("divorce");
});

test("a message that is too long is refused and does not reach the log", async () => {
  globalThis.fetch = (async () => Response.json({ id: "u1" })) as unknown as typeof fetch;
  const { app } = await import("./app");
  const res = await app.handle(
    new Request("http://api.test/chats/converse", {
      method: "POST",
      headers: { Authorization: "Bearer a", "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: "3f0c1b52-7c0e-4f6e-9a55-0d6b6a1c9e11",
        message: "my divorce ".repeat(500),
      }),
    }),
  );
  expect(res.status).toBe(422);
  expect((await res.json()).message).toBe("The request does not have the right form");
  expect(logged.join()).toContain("Request failed");
  expect(logged.join()).not.toContain("divorce");
});
