import { afterAll, beforeAll, expect, test } from "bun:test";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";

const shared = {
  share_token: "goodlink",
  is_active: true,
  conversations: { id: "c", title: "Hope", figures: { slug: "jesus" } },
  messages: [{ id: "m", role: "user", content: "Hello" }],
};
const asked: string[] = [];

const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    asked.push(pathname);
    const { token } = JSON.parse(init?.body as string);
    if (token === "nodb") return Response.json({ message: "down" }, { status: 400 });
    return Response.json(token === shared.share_token ? shared : null);
  }) as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

const open = async (token: string) => {
  const { app } = await import("./app");
  return app.handle(new Request(`http://localhost/public/share/${token}`));
};

test("a shared link opens its chat in one database call", async () => {
  const res = await open("goodlink");
  expect((await res.json()).data).toEqual(shared);
  expect(asked).toEqual(["/rest/v1/rpc/get_shared_chat"]);
});

test("a wrong link and a database error open nothing", async () => {
  for (const [token, status, error] of [
    ["wrong", 404, "Share not found or inactive"],
    ["nodb", 500, "Failed to fetch share: down"],
  ] as const) {
    const res = await open(token);
    expect(res.status).toBe(status);
    expect((await res.json()).error).toBe(error);
  }
});
