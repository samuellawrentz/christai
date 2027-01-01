import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY!,
});

/** Chats are personal: only hosts that neither keep prompts nor train on them. */
export const PRIVATE_HOSTS = { data_collection: "deny", zdr: true } as const;
