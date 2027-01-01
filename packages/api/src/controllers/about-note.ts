import type { AppType } from "../app";
import { refreshNote } from "../services/about-note";
import { ANSWER_SETTINGS } from "./chats";

/** The app calls this in the background when it opens. */
export const aboutNote = (app: AppType) =>
  app.post("/users/me/note", async ({ supabase, userId }) => ({
    changed: await refreshNote(supabase, userId, ANSWER_SETTINGS),
  }));
