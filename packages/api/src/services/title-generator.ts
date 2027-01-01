import { log } from "../libs/logger";
import { askModel } from "../libs/model";

// Use a fast, reliable model for title generation
const TITLE_MODEL = "openai/gpt-4o-mini";
const MAX_TITLE_LENGTH = 50;

/**
 * Generates a concise title for a conversation based on the first exchange
 * @param userMessage - The first user message
 * @param assistantResponse - The first assistant response
 * @returns A conversation title (max 50 chars, ~6 words)
 */
export async function generateConversationTitle(
  userMessage: string,
  assistantResponse: string,
): Promise<string> {
  try {
    const prompt = `Generate a short, descriptive title (maximum 6 words) for this conversation:

User: ${userMessage}
Assistant: ${assistantResponse}

Return only the title, no quotes or extra text.`;

    const res = await askModel({
      model: TITLE_MODEL,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 50,
      temperature: 0.5,
    });
    const { choices } = (await res.json()) as { choices: { message: { content: string } }[] };
    const title = choices[0]?.message.content ?? "";

    // Clean and truncate title
    const cleanTitle = title
      .trim()
      .replace(/^["']|["']$/g, "") // Remove surrounding quotes
      .slice(0, MAX_TITLE_LENGTH);

    return cleanTitle || getFallbackTitle(userMessage);
  } catch (error) {
    log.chat.error("Title generation failed", { error: String(error) });
    return getFallbackTitle(userMessage);
  }
}

/**
 * Fallback title: truncated first user message
 */
export function getFallbackTitle(userMessage: string): string {
  const truncated = userMessage.slice(0, MAX_TITLE_LENGTH - 3);
  // The cut can leave half an emoji, which the database refuses.
  return truncated.length < userMessage.length ? `${truncated.toWellFormed()}...` : truncated;
}
