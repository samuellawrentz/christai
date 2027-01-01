import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export { PRIVATE_HOSTS } from "./model";

export const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY!,
});
