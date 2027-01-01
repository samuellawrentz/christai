import { stepCountIs, streamText } from "ai";
import { t } from "elysia";
import type { AppType } from "../app";
import { log } from "../libs/logger";
import { openrouter, PRIVATE_HOSTS } from "../libs/openrouter";
import { buildSystemPrompt } from "../services/prompt-builder";
import { generateConversationTitle } from "../services/title-generator";
import { createBibleTools } from "../tools";

const MODEL = "deepseek/deepseek-v4.1-flash-1214";
const MESSAGE_HISTORY_LIMIT = 10;
const MAX_STEPS = 3; // tool calls + final response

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

      // RLS automatically filters by auth.uid()
      const [conversationResult, { data: userData }, historyResult] = await Promise.all([
        supabase
          .from("conversations")
          .select("id, title, figures (slug, display_name, description, is_active)")
          .eq("id", conversationId)
          .eq("is_deleted", false)
          .single(),
        supabase.from("users").select("preferences").eq("id", userId).single(),
        supabase
          .from("messages")
          .select("role, content")
          .eq("conversation_id", conversationId)
          .order("timestamp", { ascending: false })
          .limit(MESSAGE_HISTORY_LIMIT),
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
      const last = history.at(-1);
      const isRetry = last?.role === "user" && last.content === message;
      if (isRetry) history.pop();
      const userPreferences = userData?.preferences || {};

      // Create Bible tools with user's preferred translation
      const bibleTools = createBibleTools(userData?.preferences?.bible_translation);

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
      const savingUserMessage = isRetry
        ? { error: null }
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
        { role: "system" as const, content: systemPrompt },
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
      let brokeOff = false;
      const result = streamText({
        abortSignal: abort.signal,
        model: openrouter.chat(MODEL, {
          extraBody: { reasoning: { enabled: false } },
          provider: { ...PRIVATE_HOSTS, order: ["friendli", "fireworks"] },
        }),
        messages,
        tools: bibleTools,
        stopWhen: stepCountIs(MAX_STEPS),
        // Without this the model can spend every step on tools and the reply stays empty.
        prepareStep: ({ stepNumber }) =>
          stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" } : undefined,
        temperature: 0.8,
        maxOutputTokens: 1000,
        onStepFinish({ toolCalls, toolResults }) {
          if (toolCalls && toolCalls.length > 0) {
            for (const call of toolCalls) {
              log.chat.info("Tool call executed", {
                conversationId,
                tool: call.toolName,
              });
            }
          }
          if (toolResults && toolResults.length > 0) {
            log.chat.debug("Tool results received", {
              conversationId,
              resultCount: toolResults.length,
            });
          }
        },
        onError({ error }) {
          brokeOff = true;
          log.chat.error("Answer broke off", { conversationId, error: String(error) });
        },
        async onFinish({ usage, steps, finishReason }) {
          // The user sees an error and can ask again. Half an answer would stand in the way.
          if (brokeOff) return;
          // The model often writes before it looks up a verse, so every step can hold words.
          const text = steps.flatMap((step) => step.text.trim() || []).join("\n\n");
          if (!text) {
            log.chat.error("Model returned no text", { conversationId, finishReason });
            return;
          }

          // The first try can still be running when the user asks again: keep one answer.
          if (isRetry) {
            const { data: newest } = await supabase
              .from("messages")
              .select("role")
              .eq("conversation_id", conversationId)
              .order("timestamp", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (newest?.role === "assistant") return;
          }

          const durationMs = Date.now() - startTime;
          const toolCallCount = steps.filter((s) => s.toolCalls && s.toolCalls.length > 0).length;

          log.chat.info("Conversation completed", {
            conversationId,
            durationMs,
            tokens: usage?.totalTokens,
            toolCalls: toolCallCount,
            responseLength: text.length,
          });

          // Save assistant message with retry and exponential backoff
          // .select().single() ensures RLS-blocked inserts surface as errors
          const saveAssistantMessage = async (attempt = 1, maxAttempts = 3): Promise<void> => {
            const { error } = await supabase
              .from("messages")
              .insert({
                conversation_id: conversationId,
                user_id: userId,
                role: "assistant",
                content: text,
                timestamp: new Date().toISOString(),
                token_count: usage?.totalTokens,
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
                content: text.slice(0, 100),
              });
            }
          };

          await saveAssistantMessage();

          // Generate title only for the first answered exchange
          if (!conversation.title && !history.some((m) => m.role === "assistant")) {
            try {
              const title = await generateConversationTitle(message, text);
              await supabase.from("conversations").update({ title }).eq("id", conversationId);
              log.chat.debug("Title generated", { conversationId, title });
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

      return result.toUIMessageStreamResponse({ sendReasoning: false });
    },
    {
      body: t.Object({
        conversationId: t.String({ format: "uuid" }),
        message: t.String({ minLength: 1, maxLength: 4000 }),
      }),
    },
  );
};
