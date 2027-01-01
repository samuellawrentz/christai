import type { Message } from "@christianai/shared/types/api/models";
import type { UIMessage } from "ai";

export function convertToUIMessages(
  dbMessages: Pick<Message, "id" | "role" | "content">[],
): UIMessage[] {
  if (!dbMessages) return [];
  return dbMessages.map((msg) => ({
    id: msg.id,
    role: msg.role as "user" | "assistant" | "system",
    parts: [
      {
        type: "text" as const,
        text: msg.content,
        state: "done" as const,
      },
    ],
  }));
}

/** "Ask again" saves the question a second time. Show it once. */
export const withoutRepeats = <T extends Pick<Message, "role" | "content">>(messages: T[]) =>
  messages.filter(({ role, content }, i) => {
    const before = messages[i - 1];
    return !(role === "user" && before?.role === "user" && before.content === content);
  });

/** All the words of a message. The model can write, look up a verse, then write on in a new part. */
export const textOf = (message: UIMessage) =>
  message.parts
    .flatMap((part) => (part.type === "text" && part.text.trim() ? part.text : []))
    .join("\n\n");
