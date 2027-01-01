import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createBibleTools } from "./bible";

// Stands in for the two public Bible APIs: they limit requests, and then the tests failed.
const VERSE = {
  reference: "John 3:16",
  text: "For God so loved the world",
  translation_name: "King James Version",
};
const REPLIES: Record<string, unknown> = {
  "https://bible-api.com/John%203%3A16?translation=kjv": VERSE,
  "https://bible-api.com/data/kjv/random": {
    translation: { name: "King James Version" },
    random_verse: { book: "John", chapter: 3, verse: 16, text: "For God so loved the world" },
  },
  "https://bolls.life/v2/find/KJV?search=love&limit=5": {
    results: [
      { book: 43, chapter: 3, verse: 16, text: "God so <mark>loved</mark><S>25</S> the world" },
    ],
  },
};

describe("Bible Tools", () => {
  const realFetch = globalThis.fetch;
  beforeAll(() => {
    globalThis.fetch = (async (url: string) => {
      const reply = REPLIES[url];
      return reply ? Response.json(reply) : new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;
  });
  afterAll(() => {
    globalThis.fetch = realFetch;
  });

  const tools = createBibleTools("kjv");

  // Mock execution options for testing
  const mockOptions = {
    toolCallId: "test-call-id",
    messages: [],
    abortSignal: undefined,
  };

  test("should create all three tools", () => {
    expect(tools.getBibleVerse).toBeDefined();
    expect(tools.searchBible).toBeDefined();
    expect(tools.getRandomVerse).toBeDefined();
  });

  test("getBibleVerse should fetch John 3:16", async () => {
    const result = (await tools.getBibleVerse.execute!(
      { reference: "John 3:16" },
      mockOptions,
    )) as any;
    expect(result).toHaveProperty("reference");
    expect(result).toHaveProperty("text");
    expect(result).toHaveProperty("translation");
    expect(result.text).toContain("God");
  });

  test("searchBible should find verses about love", async () => {
    const result = (await tools.searchBible.execute!({ query: "love" }, mockOptions)) as any;
    expect(result).toHaveProperty("results");
    expect(Array.isArray(result.results)).toBe(true);
    expect(result.results).toEqual([{ reference: "43:3:16", text: "God so loved the world" }]);
  });

  test("getRandomVerse should return a verse", async () => {
    const result = (await tools.getRandomVerse.execute!({}, mockOptions)) as any;
    expect(result).toEqual({
      reference: "John 3:16",
      text: "For God so loved the world",
      translation: "King James Version",
    });
  });

  test("should handle invalid verse reference gracefully", async () => {
    const result = (await tools.getBibleVerse.execute!(
      { reference: "InvalidBook 999:999" },
      mockOptions,
    )) as any;
    expect(result).toHaveProperty("error");
    expect(result.error).toBe(true);
  });
});
