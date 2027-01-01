import type { User } from "@christianai/shared/types/api/models";
import { t } from "elysia";
import type { AppType } from "../app";
import { log } from "../libs/logger";
import { streamAnswer } from "../libs/model";
import { noteFields, noteForPrompt } from "../services/about-note";
import { buildSystemPrompt } from "../services/prompt-builder";
import { generateConversationTitle } from "../services/title-generator";
import { createBibleTools, mayRemember, pastChats } from "../tools";

const MODEL = "deepseek/deepseek-v4.1-flash-1214";
export const ANSWER_SETTINGS = {
  model: MODEL,
  temperature: 0.8,
  max_tokens: 1000,
  reasoning: { enabled: false },
  provider: { order: ["friendli", "fireworks"] },
};
const MESSAGE_HISTORY_LIMIT = 10;
export const MAX_STEPS = 3; // tool calls + final response

export const chats = (app: AppType) => {
  return app.post(
    "/chats/converse",
    async ({ supabase, userId, body }) => {
      const { conversationId, message } = body;
      const startTime = Date.now();
      log.chat.info("Conversation started", {
        conversationId,
        userId,
        messageLength: message.length,
      });

      const past = pastChats(supabase, userId, conversationId);
      const [conversationResult, { data: userData }, historyResult, earlier] = await Promise.all([
        supabase
          .from("conversations")
          .select("id, title, figures (slug, display_name, description, is_active)")
          .eq("id", conversationId)
          .eq("user_id", userId)
          .eq("is_deleted", false)
          .single(),
        supabase.from("users").select(noteFields()).eq("id", userId).single<User>(),
        supabase
          .from("messages")
          .select("id, role, content")
          .eq("conversation_id", conversationId)
          .order("timestamp", { ascending: false })
          .limit(MESSAGE_HISTORY_LIMIT),
        past.titles(),
      ]);

      const { data: conversation, error: convError } = conversationResult;
      if (convError || !conversation) {
        throw new Error("Conversation not found or access denied");
      }

      // conversations.figure_id -> figures (single object relation)
      const figure = conversation.figures as unknown as {
        slug: string;
        display_name: string;
        description: string | null;
        is_active: boolean;
      } | null;
      if (!figure?.is_active) {
        throw new Error("Figure not found or inactive");
      }

      if (historyResult.error) {
        throw new Error(`Failed to load messages: ${historyResult.error.message}`);
      }
      const history = historyResult.data.reverse();
      // "Ask again" sends a question that is already saved and has no answer: use the saved one.
      // Older chats can hold it more than once.
      let savedQuestion: { id: string } | undefined;
      while (history.at(-1)?.role === "user" && history.at(-1)?.content === message) {
        const same = history.pop();
        savedQuestion ??= same;
      }
      const userPreferences = userData?.preferences || {};

      const titles = userData && mayRemember(userPreferences) ? earlier : "";
      const tools = { ...createBibleTools(), ...(titles && past.tools) };

      // Build complete system prompt
      const systemPrompt = buildSystemPrompt(
        figure.slug,
        figure.display_name,
        figure.description || "",
        userPreferences,
      );

      // Save user message to database (trigger auto-updates conversation metadata).
      // Promise.resolve sends it now, so it runs while the model starts.
      // .select().single() ensures RLS-blocked inserts surface as errors
      const savingUserMessage = savedQuestion
        ? { data: savedQuestion, error: null }
        : Promise.resolve(
            supabase
              .from("messages")
              .insert({
                conversation_id: conversationId,
                user_id: userId,
                role: "user",
                content: message,
                timestamp: new Date().toISOString(),
              })
              .select()
              .single(),
          );

      // Build messages array for AI
      const messages = [
        { role: "system" as const, content: systemPrompt + noteForPrompt(userData) + titles },
        ...history.map((msg) => ({
          role: msg.role as "user" | "assistant",
          content: msg.content,
        })),
        { role: "user" as const, content: message },
      ];

      log.chat.debug("Streaming AI response", {
        model: MODEL,
        historyLength: history.length,
        figure: figure.slug,
      });

      // Stream AI response
      const abort = new AbortController();
      const answer = streamAnswer({
        abort,
        request: { ...ANSWER_SETTINGS, messages },
        tools,
        maxSteps: MAX_STEPS,
        // Half an answer is not saved: it would stand in the way of asking again.
        onError: (error) =>
          log.chat.error("Answer broke off", { conversationId, error: String(error) }),
        async onFinish({ text, tokens, steps }) {
          if (!text) {
            log.chat.error("Model returned no text", { conversationId });
            return;
          }

          // An answer without its question must not stay in the chat.
          const question = await savingUserMessage;
          if (question.error) return;

          const durationMs = Date.now() - startTime;

          log.chat.info("Conversation completed", {
            conversationId,
            durationMs,
            tokens,
            steps,
            responseLength: text.length,
          });

          // Save assistant message with retry and exponential backoff
          // .select().single() ensures RLS-blocked inserts surface as errors
          // Says if the answer is saved.
          const saveAssistantMessage = async (attempt = 1, maxAttempts = 3): Promise<boolean> => {
            // The first try can still be running when the user asks again or writes on. So an answer
            // is saved only while its question is the last message. shortcut: requests that cross
            // within moments can still save twice, only a unique key in the database would stop that.
            const { data: newest, error: newestError } = await supabase
              .from("messages")
              .select("id")
              .eq("conversation_id", conversationId)
              .order("timestamp", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (newest && newest.id !== question.data.id) {
              log.chat.info("Late answer not saved", { conversationId });
              return false;
            }
            // A second answer is better than none, so the answer is saved also without the check.
            if (newestError) {
              log.chat.error("Could not check for a newer message", {
                conversationId,
                error: newestError.message,
              });
            }

            const { error } = await supabase
              .from("messages")
              .insert({
                conversation_id: conversationId,
                user_id: userId,
                role: "assistant",
                content: text,
                timestamp: new Date().toISOString(),
                token_count: tokens,
              })
              .select()
              .single();

            if (error) {
              log.chat.error("Failed to save assistant message", {
                conversationId,
                error: error.message,
                attempt,
                maxAttempts,
              });
              if (attempt < maxAttempts) {
                await new Promise((r) => setTimeout(r, 500 * attempt)); // Exponential backoff
                return saveAssistantMessage(attempt + 1, maxAttempts);
              }
              // All retries exhausted - log critical error
              log.chat.error("CRITICAL: Assistant message lost after all retries", {
                conversationId,
              });
            }
            return !error;
          };

          if (!(await saveAssistantMessage())) return;

          // Generate title only for the first answered exchange
          if (!conversation.title && !history.some((m) => m.role === "assistant")) {
            try {
              const title = await generateConversationTitle(message, text);
              await supabase.from("conversations").update({ title }).eq("id", conversationId);
              log.chat.debug("Title generated", { conversationId });
            } catch (error) {
              log.chat.error("Failed to generate title", { conversationId, error: String(error) });
            }
          }
        },
      });

      const { error: userMsgError } = await savingUserMessage;
      if (userMsgError) {
        abort.abort();
        log.chat.error("Failed to save user message", {
          conversationId,
          error: userMsgError.message,
        });
        throw new Error("Failed to save message");
      }

      return answer;
    },
    {
      body: t.Object({
        conversationId: t.String({ format: "uuid" }),
        message: t.String({ minLength: 1, maxLength: 4000 }),
      }),
    },
  );
};
