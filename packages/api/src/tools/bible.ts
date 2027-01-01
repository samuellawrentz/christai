import { log } from "../libs/logger";
import type { ChatTool } from "../libs/model";
import type { BibleVerseResponse, BollsSearchResponse, RandomVerseResponse } from "./types";

const BIBLE_API_TIMEOUT = 5000;

// Helper to fetch with timeout
async function fetchWithTimeout(url: string, timeout = BIBLE_API_TIMEOUT): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

const TRANSLATION = "kjv";

const textInput = (name: string, description: string) => ({
  type: "object",
  properties: { [name]: { type: "string", description } },
  required: [name],
  additionalProperties: false,
});

type BibleTool = "getBibleVerse" | "searchBible" | "getRandomVerse";

export const createBibleTools = (): Record<BibleTool, ChatTool> => {
  return {
    getBibleVerse: {
      description:
        "Fetch a Bible verse or passage by reference. Use when citing scripture or when user asks for a specific verse.",
      parameters: textInput(
        "reference",
        'Bible reference like "John 3:16" or "Romans 8:28-39" or "Psalm 23"',
      ),
      execute: async (input) => {
        const startTime = Date.now();
        log.tools.info("getBibleVerse called", {
          reference: input.reference,
          translation: TRANSLATION,
        });

        try {
          const url = `https://bible-api.com/${encodeURIComponent(input.reference)}?translation=${TRANSLATION}`;
          const res = await fetchWithTimeout(url);

          if (!res.ok) {
            log.tools.warn("getBibleVerse not found", {
              reference: input.reference,
              status: res.status,
            });
            return { error: true, message: `Could not find verse: ${input.reference}` };
          }

          const data = (await res.json()) as BibleVerseResponse;
          log.tools.info("getBibleVerse success", {
            reference: data.reference,
            durationMs: Date.now() - startTime,
          });
          return {
            reference: data.reference,
            text: data.text,
            translation: data.translation_name || TRANSLATION.toUpperCase(),
          };
        } catch (error) {
          log.tools.error("getBibleVerse failed", {
            reference: input.reference,
            error: String(error),
          });
          return { error: true, message: `Failed to fetch verse: ${input.reference}` };
        }
      },
    },

    searchBible: {
      description:
        "Search Bible for verses containing specific words or phrases. Use when looking for verses about a topic.",
      parameters: textInput(
        "query",
        'Search terms like "love neighbor" or "faith hope" or "forgiveness"',
      ),
      execute: async (input) => {
        const startTime = Date.now();
        log.tools.info("searchBible called", {
          query: input.query,
          translation: TRANSLATION,
        });

        try {
          // bolls.life uses uppercase translation codes
          const translation = TRANSLATION.toUpperCase();
          const url = `https://bolls.life/v2/find/${translation}?search=${encodeURIComponent(input.query)}&limit=5`;
          const res = await fetchWithTimeout(url);

          if (!res.ok) {
            log.tools.warn("searchBible failed", { query: input.query, status: res.status });
            return { error: true, message: `Search failed for: ${input.query}` };
          }

          const data = (await res.json()) as BollsSearchResponse;
          log.tools.info("searchBible success", {
            query: input.query,
            resultCount: data.results.length,
            durationMs: Date.now() - startTime,
          });
          return {
            query: input.query,
            results: data.results.map((v) => ({
              reference: `${v.book}:${v.chapter}:${v.verse}`,
              text: v.text
                .replace(/<[^>]*>/g, "") // Strip HTML tags
                .replace(/<S>\d+<\/S>/g, "") // Strip Strong's numbers
                .replace(/\d{1,5}(?!\d)/g, "") // Strip remaining Strong's numbers
                .replace(/\s+/g, " ") // Normalize whitespace
                .trim(),
            })),
            translation: translation,
          };
        } catch (error) {
          log.tools.error("searchBible failed", { query: input.query, error: String(error) });
          return { error: true, message: `Search failed for: ${input.query}` };
        }
      },
    },

    getRandomVerse: {
      description:
        "Get a random Bible verse for inspiration, encouragement, or when starting a conversation.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      execute: async () => {
        const startTime = Date.now();
        log.tools.info("getRandomVerse called", { translation: TRANSLATION });

        try {
          const url = `https://bible-api.com/data/${TRANSLATION}/random`;
          const res = await fetchWithTimeout(url);

          if (!res.ok) {
            log.tools.warn("getRandomVerse failed", { status: res.status });
            return { error: true, message: "Could not get random verse" };
          }

          const data = (await res.json()) as RandomVerseResponse;
          const { book, chapter, verse, text } = data.random_verse;
          const reference = `${book} ${chapter}:${verse}`;
          log.tools.info("getRandomVerse success", {
            reference,
            durationMs: Date.now() - startTime,
          });
          return {
            reference,
            text,
            translation: data.translation.name,
          };
        } catch (error) {
          log.tools.error("getRandomVerse failed", { error: String(error) });
          return { error: true, message: "Could not get random verse" };
        }
      },
    },
  };
};
