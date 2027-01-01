import type { SupabaseClient } from "@supabase/supabase-js";
import { t } from "elysia";
import type { AppType } from "../app";
import { noNote } from "../services/about-note";
import { sign, unpack } from "../services/first-chat";
import { getFallbackTitle } from "../services/title-generator";

const UNIQUE_VIOLATION = "23505";

async function requireOwner(
  supabase: SupabaseClient,
  userId: string,
  conversationId: string | undefined,
) {
  const { data, error } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .eq("is_deleted", false)
    .maybeSingle();
  if (error) throw new Error(`Failed to fetch conversation: ${error.message}`);
  if (!data) throw new Error("Conversation not found");
}

export const conversations = (app: AppType) => {
  return app
    .get("/figures/:slug", async ({ supabase, params }) => {
      const { data, error } = await supabase
        .from("figures")
        .select("*")
        .eq("slug", params.slug)
        .eq("is_active", true)
        .single();

      if (error) throw new Error(`Failed to fetch figure: ${error.message}`);
      if (!data) throw new Error("Figure not found");

      return data;
    })
    .get("/conversations", async ({ supabase, userId }) => {
      const { data, error } = await supabase
        .from("conversations")
        .select(`
          *,
          figures (
            id,
            display_name,
            avatar_url
          )
        `)
        .eq("user_id", userId)
        .eq("is_deleted", false)
        .order("last_message_at", { ascending: false });

      if (error) throw new Error(`Failed to fetch conversations: ${error.message}`);

      return data;
    })
    .post("/conversations", async ({ supabase, userId, body }) => {
      const { figure_id } = body as { figure_id: number };

      // Create conversation (RLS ensures user_id matches auth.uid())
      const { data: conversation, error: convError } = await supabase
        .from("conversations")
        .insert({
          user_id: userId, // Still need to set this on insert
          figure_id,
          created_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (convError) throw new Error(`Failed to create conversation: ${convError.message}`);

      return conversation;
    })
    .post(
      "/conversations/first",
      async ({ supabase, userId, body, set }) => {
        const first = await unpack(body.chat, body.proof);
        if (!first) {
          // 400 tells the app to drop its copy. Any other error means: try again.
          set.status = 400;
          throw new Error("This chat was not written here");
        }

        const { data: figure, error: figureError } = await supabase
          .from("figures")
          .select("id")
          .eq("slug", first.slug)
          .single();
        if (figureError) throw new Error(`Failed to fetch figure: ${figureError.message}`);

        // The same words get the same ids, so sending them again does not save them twice.
        const idOf = async (part: string) =>
          (await sign(`id ${userId} ${part} ${body.chat}`)).replace(
            /^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/,
            "$1-$2-4$3-8$4-$5",
          );
        const id = await idOf("chat");
        const now = Date.now();
        const { error } = await supabase.from("conversations").insert({
          id,
          user_id: userId,
          figure_id: figure.id,
          title: getFallbackTitle(first.messages[0]?.content ?? ""),
          created_at: new Date(now).toISOString(),
        });
        if (error) {
          if (error.code !== UNIQUE_VIOLATION) {
            throw new Error(`Failed to create conversation: ${error.message}`);
          }
          const { data: saved, error: savedError } = await supabase
            .from("conversations")
            .select("id")
            .eq("id", id)
            .eq("is_deleted", false)
            .maybeSingle();
          if (savedError) throw new Error(`Failed to fetch conversation: ${savedError.message}`);
          if (!saved) {
            set.status = 400;
            throw new Error("This chat was deleted");
          }
        }

        const messages = await Promise.all(
          first.messages.map(async ({ role, content }, i) => ({
            id: await idOf(`message ${i}`),
            conversation_id: id,
            user_id: userId,
            role,
            content,
            timestamp: new Date(now + i).toISOString(),
          })),
        );
        const { error: messagesError } = await supabase
          .from("messages")
          .upsert(messages, { ignoreDuplicates: true });
        if (messagesError) throw new Error(`Failed to save messages: ${messagesError.message}`);

        return { id };
      },
      {
        body: t.Object({
          // Two messages of 1,000 characters and two answers stay far below this.
          chat: t.String({ maxLength: 50_000 }),
          proof: t.String({ maxLength: 64 }),
        }),
      },
    )
    .get("/conversations/:id", async ({ supabase, userId, params }) => {
      const { data, error } = await supabase
        .from("conversations")
        .select(`
           *,
           figures (
             id,
             display_name,
             avatar_url
           )
         `)
        .eq("id", params.id)
        .eq("user_id", userId)
        .eq("is_deleted", false)
        .single();

      if (error) throw new Error(`Failed to fetch conversation: ${error.message}`);
      if (!data) throw new Error("Conversation not found");

      return data;
    })
    .get("/conversations/:id/messages", async ({ supabase, userId, params }) => {
      const [, { data, error }] = await Promise.all([
        requireOwner(supabase, userId, params.id),
        supabase
          .from("messages")
          .select("*")
          .eq("conversation_id", params.id)
          .order("timestamp", { ascending: true }),
      ]);

      if (error) throw new Error(`Failed to fetch messages: ${error.message}`);

      return data;
    })
    .post("/conversations/:id/share", async ({ supabase, userId, params }) => {
      const conversationId = params.id;
      const shareToken = crypto.randomUUID().slice(0, 8);
      await requireOwner(supabase, userId, conversationId);

      // Check if share already exists for this conversation
      const { data: existing } = await supabase
        .from("conversation_shares")
        .select("share_token")
        .eq("conversation_id", conversationId)
        .eq("is_active", true)
        .single();

      if (existing) {
        return {
          share_token: existing.share_token,
          share_url: `https://app.talktojesustoday.com/share/${existing.share_token}`,
        };
      }

      // Create new share (user_id required by RLS policy)
      const { data, error } = await supabase
        .from("conversation_shares")
        .insert({
          conversation_id: conversationId,
          user_id: userId,
          share_token: shareToken,
          is_active: true,
        })
        .select("share_token")
        .single();

      if (error) throw new Error(`Failed to create share: ${error.message}`);

      return {
        share_token: data.share_token,
        share_url: `https://app.talktojesustoday.com/share/${data.share_token}`,
      };
    })
    .delete("/conversations/:id", async ({ supabase, userId, params }) => {
      // The note can hold words of this chat. It goes first: if that fails, nothing is deleted.
      // And once more after, for a note that was written from this chat in between.
      const dropNote = async (attempt = 1): Promise<void> => {
        const { error } = await supabase.from("users").update(noNote()).eq("id", userId);
        if (error && attempt < 3) return dropNote(attempt + 1);
        if (error) throw new Error(`Failed to delete the note: ${error.message}`);
      };
      await dropNote();

      const { data, error } = await supabase
        .from("conversations")
        .update({ is_deleted: true })
        .eq("id", params.id)
        .eq("user_id", userId)
        .select()
        .single();

      if (error) throw new Error(`Failed to delete conversation: ${error.message}`);
      if (!data) throw new Error("Conversation not found");
      await dropNote();

      return data;
    })
    .patch("/conversations/:id", async ({ supabase, userId, params, body }) => {
      const { title } = body as { title: string };

      if (!title || title.trim() === "") {
        throw new Error("Title cannot be empty");
      }

      const { data, error } = await supabase
        .from("conversations")
        .update({ title: title.trim() })
        .eq("id", params.id)
        .eq("user_id", userId)
        .select()
        .single();

      if (error) throw new Error(`Failed to update conversation: ${error.message}`);
      if (!data) throw new Error("Conversation not found");

      return data;
    })
    .patch("/conversations/:id/bookmark", async ({ supabase, userId, params }) => {
      // First, get current bookmark status
      const { data: current, error: fetchError } = await supabase
        .from("conversations")
        .select("is_bookmarked")
        .eq("id", params.id)
        .eq("user_id", userId)
        .single();

      if (fetchError) throw new Error(`Failed to fetch conversation: ${fetchError.message}`);
      if (!current) throw new Error("Conversation not found");

      // Toggle bookmark
      const { data, error } = await supabase
        .from("conversations")
        .update({ is_bookmarked: !current.is_bookmarked })
        .eq("id", params.id)
        .eq("user_id", userId)
        .select()
        .single();

      if (error) throw new Error(`Failed to update bookmark: ${error.message}`);
      if (!data) throw new Error("Conversation not found");

      return data;
    });
};
