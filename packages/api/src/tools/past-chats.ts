import type { UserPreferences } from "@christianai/shared/types/api/models";
import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "../libs/logger";
import type { ChatTool } from "../libs/model";

const MAX_TITLES = 10;
const MAX_FOUND = 8;
const MAX_WORDS = 5;
const MAX_LENGTH = 300;
const TITLES_MS = 1000;
const SEARCH_MS = 5000;

const day = (time: string) => time.slice(0, 10);
/** The part of a message around the first word that was found. */
const cut = (text: string, words: string[]) => {
  const places = words.map((word) => text.toLowerCase().indexOf(word.toLowerCase()));
  const first = Math.min(...places.filter((place) => place >= 0));
  const start = Number.isFinite(first) ? Math.max(0, first - 100) : 0;
  const part = text.slice(start, start + MAX_LENGTH).toWellFormed();
  return `${start ? "..." : ""}${part}${start + MAX_LENGTH < text.length ? "..." : ""}`;
};

/** Only letters and digits: the words go into a filter, where a comma or a bracket has a meaning. */
const searchWords = (words: string) =>
  (words.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((word) => !/^[a-z]$/i.test(word))
    .slice(0, MAX_WORDS);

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
      // Empty when the person is no longer offered.
      const figure = figures as unknown as { display_name: string } | null;
      const who = figure ? `, with ${figure.display_name}` : "";
      return `- ${day(last_message_at ?? created_at)}${who}: ${title ?? "no title"}`;
    });
    return `

---

## Earlier Chats
Today is ${day(new Date().toISOString())}. The last chats of this user:
${list.join("\n")}

- These are titles only. To know what the user wrote, call **searchPastChats**
- Call it before you answer when the user asks about something from before, or speaks of a person, a thing or an event as if you know it ("it", "her", "my wife", "I got it")
- You have one memory for all these chats, but the user may have written it to someone else. Say "you wrote", not "you told me"
- Say that you remember something only if it is in this chat or the tool found it. If not, say so and ask. Do not guess what happened
- Use only what helps now, without a list and without a judgement. Bring up a painful or private matter only if the user does`;
  };

  const newest = async (words: string[]) => {
    let query = supabase
      .from("messages")
      .select("content, timestamp, conversations!inner (title)")
      .eq("user_id", userId)
      .eq("role", "user")
      .neq("conversation_id", openChatId)
      .eq("conversations.is_deleted", false);
    if (words.length) query = query.or(words.map((word) => `content.ilike.*${word}*`).join());
    const { data, error } = await query
      .order("timestamp", { ascending: false })
      .limit(MAX_FOUND)
      .abortSignal(AbortSignal.timeout(SEARCH_MS));
    // The message of the error can hold the words.
    if (error) throw new Error(`Earlier chats not searched: ${error.code}`);
    return data.map(({ content, timestamp, conversations }) => ({
      date: day(timestamp),
      chat: (conversations as unknown as { title: string | null }).title,
      userWrote: cut(content, words),
    }));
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
      const found = words.length ? await newest(words) : [];
      // Words that miss are common ("her"), and the newest messages often hold the answer.
      return found.length ? { found } : { found, newestMessages: await newest([]) };
    },
  };

  return { titles, tools: { searchPastChats } };
}
