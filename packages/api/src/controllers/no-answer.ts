import type { Elysia } from "elysia";
import { log } from "../libs/logger";

const MAX_BYTES = 16;
// shortcut: each running copy of the Worker counts for itself. Count in one place if this is not enough.
const LINES_PER_MINUTE = 10;
/** The first match counts: Edge also says Chrome, and most also say Safari. */
const BROWSERS = ["Edg", "OPR", "SamsungBrowser", "FxiOS", "Firefox", "CriOS", "Chrome", "Safari"];

let minute = 0;
let lines = 0;
function mayLog() {
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) {
    minute = now;
    lines = 0;
  }
  return lines++ < LINES_PER_MINUTE;
}

/**
 * The app tells here that a message got no whole answer: which chat, and the HTTP status or "check".
 * It comes before the request log in app.ts: a report writes one line, and none above the limit.
 */
export const noAnswer = (app: Elysia) =>
  app.post(
    "/no-answer",
    async ({ request }) => {
      const { headers } = request;
      const size = Number(headers.get("Content-Length") ?? Number.POSITIVE_INFINITY);
      const text = size <= MAX_BYTES ? await request.text() : "";
      const [, chat, code] = text.match(/^(visitor|member) (\d{1,3}|check)$/) ?? [];
      if (!chat) return new Response(null, { status: 400 });

      if (mayLog()) {
        const agent = headers.get("User-Agent") ?? "";
        const browser = BROWSERS.find((name) => agent.includes(name)) ?? "other";
        log.chat.warn("No answer in the app", { chat, code, browser });
      }
      return new Response(null, { status: 204 });
    },
    { parse: "none" },
  );
