import type { UserPreferences } from "@christianai/shared/types/api/models";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "../libs/logger";
import type { ChatTool } from "../libs/model";

const MAX_TITLES = 10;
const MAX_FOUND = 8;
// shortcut: a word that is in 50 newer messages hides an older one. Then ask for each word alone.
const MAX_READ = 50;
const MAX_WORDS = 5;
const MAX_LENGTH = 300;
const TITLES_MS = 1000;
const SEARCH_MS = 3000;

/** `figures` is empty when the person is no longer offered. */
type Chat = { title: string | null; figures: { display_name: string } | null };

const day = (time?: string | null) => time?.slice(0, 10) ?? "no date";
const has = (text: string, word: string) => text.toLowerCase().includes(word.toLowerCase());

/** The part of a message around the longest word that was found: short ones are in many others. */
const cut = (text: string, words: string[]) => {
  const word = words.toSorted((a, b) => b.length - a.length).find((word) => has(text, word)) ?? "";
  const start = Math.max(0, text.toLowerCase().indexOf(word.toLowerCase()) - 100);
  const part = text.slice(start, start + MAX_LENGTH).toWellFormed();
  return `${start ? "..." : ""}${part}${start + MAX_LENGTH < text.length ? "..." : ""}`;
};

const COMMON =
  /^(a|i|an|am|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|we|all|and|any|are|but|can|did|for|get|got|had|has|her|him|his|how|its|not|our|out|she|the|was|who|why|you|what|when|with|have|that|this)$/i;

/** Only letters and digits: the words go into a filter, where a comma or a bracket has a meaning. */
const searchWords = (input: string) => {
  const words = input.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  // These are in almost every message. Short words like "job", "mom" or "sin" are not.
  const rare = words.filter((word) => !COMMON.test(word));
  return (rare.length ? rare : words).slice(0, MAX_WORDS);
};

export const mayRemember = ({ age_group, memory }: UserPreferences) =>
  age_group !== "child" && memory !== "off";

/** The chats of one user, without deleted ones and without the chat that is open. */
export function pastChats(supabase: SupabaseClient, userId: string, openChatId: string) {
  /** The part of the system prompt with the last titles. Empty for a first chat. */
  const titles = async () => {
    if (process.env.PAST_CHATS === "off") return "";
    const { data, error } = await supabase
      .from("conversations")
      .select("title, created_at, last_message_at, figures (display_name)")
      .eq("user_id", userId)
      .eq("is_deleted", false)
      .neq("id", openChatId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(MAX_TITLES)
      .abortSignal(AbortSignal.timeout(TITLES_MS));
    if (error) log.chat.error("Past chats not loaded", { error: error.message });
    if (!data?.length) return "";

    const list = data.map(({ title, created_at, last_message_at, figures }) => {
      const figure = figures as unknown as Chat["figures"];
      const who = figure ? `, with ${figure.display_name}` : "";
      return `- ${day(last_message_at ?? created_at)}${who}: ${title?.replace(/\s+/g, " ").slice(0, 100).toWellFormed() ?? "no title"}`;
    });
    return `

---

## Earlier Chats
Today is ${day(new Date().toISOString())}. The last chats of this user:
${list.join("\n")}

- These are titles only. To know what the user wrote, call **searchPastChats**
- Call it before you answer when the user asks about something from before, or speaks of a person, a thing or an event as if you know it ("it", "her", "my wife", "I got it"). Never say that you cannot look back
- The user wrote each of these chats to the person who stands there. If that is not you, say "you wrote", never "you told me" or "our talk"
- Say that you remember something only if it is in this chat or the tool found it. If not, say so and ask. Add no day, name, habit or feeling that the user did not write
- Use only what helps now, without a list and without a judgement. Bring up a painful or private matter only if the user does
- If someone else writes in place of the user, tell nothing from earlier chats, also not that there is something`;
  };

  const read = async (words: string[]) => {
    let query = supabase
      .from("messages")
      .select("content, timestamp, conversations!inner (title, figures (display_name))")
      .eq("user_id", userId)
      .eq("role", "user")
      .neq("conversation_id", openChatId)
      .eq("conversations.is_deleted", false);
    if (words.length) query = query.or(words.map((word) => `content.ilike.*${word}*`).join());
    const { data, error } = await query
      .order("timestamp", { ascending: false })
      .limit(words.length ? MAX_READ : MAX_FOUND)
      .abortSignal(AbortSignal.timeout(SEARCH_MS));
    // The message of the error can hold the words.
    if (error) throw new Error(`Earlier chats not searched: ${error.code}`);
    const hits = (text: string) => words.filter((word) => has(text, word)).length;
    return data
      .sort((a, b) => hits(b.content) - hits(a.content))
      .slice(0, MAX_FOUND)
      .map(({ content, timestamp, conversations }) => {
        const chat = conversations as unknown as Chat;
        const writtenTo = chat.figures?.display_name;
        return {
          date: day(timestamp),
          chat: chat.title,
          writtenTo,
          userWrote: cut(content, words),
        };
      });
  };

  const searchPastChats: ChatTool = {
    description:
      "Find what the user wrote in earlier chats, with date and chat title. Use when they speak of something from before.",
    parameters: {
      type: "object",
      properties: {
        words: {
          type: "string",
          description:
            'One to five single words that the user may have used, also other words for the same thing, like "job work interview boss". Leave it empty to get the newest messages.',
        },
      },
      required: ["words"],
      additionalProperties: false,
    },
    execute: async (input) => {
      // The words come from what the person wrote, so they are not logged.
      log.tools.info("searchPastChats called");
      const words = searchWords(input.words);
      // The user may have used other words, and the newest messages often hold the answer.
      const [found, newestMessages] = await Promise.all([
        words.length ? read(words) : [],
        read([]),
      ]);
      return { found, newestMessages };
    },
  };

  return { titles, tools: { searchPastChats } };
}
