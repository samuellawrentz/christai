import { api } from "./api";

/**
 * Tells our API that a message got no whole answer. Never what was written, or by whom.
 * The browser sends a beacon with plain text without asking the API first, so it also arrives when
 * the browser blocks the chat request.
 */
export const tellNoAnswer = (chat: "visitor" | "member", code: number | "check") =>
  // Leaving the page also breaks off an answer. That is not a fault, and then this never runs.
  setTimeout(() => navigator.sendBeacon(`${api.baseUrl}/no-answer`, `${chat} ${code}`), 500);
