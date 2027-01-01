import type { Message } from "@christianai/shared/types/api/models";
import type { UIMessage } from "ai";

export function convertToUIMessages(dbMessages: Message[]): UIMessage[] {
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

/** All the words of a message. The model can write, look up a verse, then write on in a new part. */
export const textOf = (message: UIMessage) =>
  message.parts
    .flatMap((part) => (part.type === "text" && part.text.trim() ? part.text : []))
    .join("\n\n");
