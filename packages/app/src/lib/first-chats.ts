import type { UIMessage } from "ai";

/**
 * What a visitor wrote to each person before sign-in. It waits in this browser tab only.
 * `before` is the answered part, signed by the API. `draft` is the text in the field. After sign-in
 * the draft waits under the id of the saved chat.
 */
export type FirstChat = { before?: { chat: string; proof: string }; draft?: string };

const KEY = "first-chats";

export const readFirstChats = (): Partial<Record<string, FirstChat>> =>
  JSON.parse(sessionStorage.getItem(KEY) ?? "{}");

export function keepFirstChat(slug: string, chat: FirstChat) {
  sessionStorage.setItem(KEY, JSON.stringify({ ...readFirstChats(), [slug]: chat }));
}

export const hasAnswers = () => Object.values(readFirstChats()).some((chat) => chat?.before);
export const forgetFirstChats = () => sessionStorage.removeItem(KEY);

export type SignedMessage = UIMessage<FirstChat["before"]>;
type Row = { role: "user" | "assistant"; content: string };

/** The answered messages, to show them again after a reload. */
export function readAnswered(slug: string): SignedMessage[] {
  const before = readFirstChats()[slug]?.before;
  const rows: Row[] = before ? JSON.parse(before.chat).messages : [];
  return rows.map(({ role, content }, i) => ({
    id: String(i),
    role,
    parts: [{ type: "text", text: content }],
  }));
}
