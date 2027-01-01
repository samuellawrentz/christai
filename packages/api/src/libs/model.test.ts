import { afterEach, expect, test } from "bun:test";
import { askModel } from "./model";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("a busy model is asked again, a refused request is not", async () => {
  const request = { model: "m", messages: [], max_tokens: 1, temperature: 0 };
  const statuses = [503, 200, 400, 200];
  globalThis.fetch = (async () =>
    new Response(null, { status: statuses.shift() })) as unknown as typeof fetch;

  expect((await askModel(request)).status).toBe(200);
  await expect(askModel(request)).rejects.toThrow("400");
  expect(statuses).toEqual([200]);
});
