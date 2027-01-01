import type { APIResponse } from "@christianai/shared/types/api/response";
import { cors } from "@elysiajs/cors";
import { createClient } from "@supabase/supabase-js";
import { logger } from "@tqman/nice-logger";
import { Elysia, ElysiaCustomStatusResponse } from "elysia";
import { aboutNote } from "./controllers/about-note";
import { chats } from "./controllers/chats";
import { conversations } from "./controllers/conversations";
import { figures } from "./controllers/figures";
import { noAnswer } from "./controllers/no-answer";
import { publicChat } from "./controllers/public-chat";
import { root as openRoutes } from "./controllers/root";
import { users } from "./controllers/users";
import { authPlugin } from "./libs/auth";
import { log } from "./libs/logger";

// Public Supabase client (anon key, no auth)
const publicSupabase = createClient(
  process.env.SUPABASE_URL || "",
  process.env.SUPABASE_ANON_KEY || "",
);

export type AppType = ReturnType<typeof createApp>;

const createApp = () => {
  return new Elysia()
    .use(noAnswer)
    .use(
      logger({
        // The default loads the date rules of a language, a fifth of the CPU time of a first chat.
        withTimestamp: () => new Date().toISOString(),
      }),
    )
    .use(
      cors({
        origin: [
          "http://localhost:5173",
          "https://talktojesustoday.com",
          "https://www.talktojesustoday.com",
          "https://app.talktojesustoday.com",
          "http://localhost:8081",
          // Lets a workers.dev copy of the app call the API before DNS moves.
          ...(process.env.EXTRA_CORS_ORIGIN ? [process.env.EXTRA_CORS_ORIGIN] : []),
        ],
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        // The chat library sets User-Agent. Safari asks for it and blocks the message without it.
        allowedHeaders: ["Content-Type", "Authorization", "User-Agent"],
        credentials: true,
        maxAge: 7200,
      }),
    )
    .onRequest(({ set }) => {
      set.headers["x-request-id"] = crypto.randomUUID();
    })
    .get("/health", () => ({ status: "ok" }))
    .get("/public/share/:token", async ({ params, set }) => {
      // The database function opens only the chat of this link.
      const { data: share, error } = await publicSupabase.rpc("get_shared_chat", {
        token: params.token,
      });
      if (error) throw new Error(`Failed to fetch share: ${error.message}`);
      if (!share) {
        set.status = 404;
        throw new Error("Share not found or inactive");
      }
      // The app reads `data`. The wrapper below adds it only to routes that come after it.
      return { data: share };
    })
    .use(publicChat)
    .use(authPlugin);
};

export const app = createApp()
  .onAfterHandle(({ responseValue, status }) => {
    if (responseValue instanceof ElysiaCustomStatusResponse && responseValue.code >= 400)
      return status(401);

    // Bypass wrapper for Response objects (includes streams, redirects, etc.)
    if (responseValue instanceof Response) return responseValue;

    const response: APIResponse = {
      success: true,
      data: responseValue ?? null,
      error: null,
      message: "Success",
      timestamp: new Date().toISOString(),
    };

    return response;
  })
  .onError(({ code, error, path, request, set }) => {
    // The message of a validation error repeats the whole request, with what the person wrote.
    const errorMessage =
      code === "VALIDATION"
        ? "The request does not have the right form"
        : error instanceof Error
          ? error.message
          : error.toString();
    log.api.error("Request failed", {
      path,
      method: request.method,
      error: errorMessage,
      stack:
        code !== "VALIDATION" && error instanceof Error
          ? error.stack?.split("\n").slice(0, 3).join(" ")
          : undefined,
    });

    if (!set.status || set.status === 200) {
      set.status = 500;
    }

    const response: APIResponse = {
      success: false,
      data: null,
      error: errorMessage,
      message: errorMessage,
      timestamp: new Date().toISOString(),
    };

    return response;
  })
  .use(openRoutes)
  .use(figures)
  .use(users)
  .use(aboutNote)
  .use(conversations)
  .use(chats);
