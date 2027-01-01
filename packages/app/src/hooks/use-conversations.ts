import type { Conversation, Figure, Message } from "@christianai/shared/types/api/models";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UIMessage } from "ai";
import { toast } from "sonner";
import { conversationsApi } from "@/lib/api";
import { APIError } from "@/lib/query-client";
import { convertToUIMessages, withoutRepeats } from "@/utils/message-adapter";
import { NOTE_QUERY_KEY, USER_QUERY_KEY } from "./use-user";

const lastUsed = (chat: Conversation) =>
  new Date(chat.last_message_at || chat.updated_at).getTime();
const newestFirst = (chats: Conversation[]) => chats.toSorted((a, b) => lastUsed(b) - lastUsed(a));

export function useConversations() {
  return useQuery({
    queryKey: ["conversations"],
    queryFn: conversationsApi.list,
    select: newestFirst,
    staleTime: 30 * 1000, // 30 seconds (conversations update frequently)
  });
}

export function useCreateConversation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (figure: Figure) => conversationsApi.create(figure.id),
    onSuccess: (conversation, figure) => {
      // A new chat is empty: fill the cache so the first message goes out without two more requests.
      queryClient.setQueryData(["conversations", conversation.id], {
        ...conversation,
        figures: figure,
      });
      queryClient.setQueryData(["conversations", conversation.id, "messages"], []);
      // Invalidate conversations list to refetch
      queryClient.invalidateQueries({ queryKey: ["conversations"], exact: true });
      // Note: Navigation is handled by the component, not here
    },
    onError: (error) => {
      toast.error("Failed to start conversation. Please try again.");
      console.error("Create conversation error:", error);
    },
  });
}

export function useConversation(conversationId: string) {
  return useQuery({
    queryKey: ["conversations", conversationId],
    queryFn: () => conversationsApi.get(conversationId),
    enabled: !!conversationId,
  });
}

export function useConversationMessages(conversationId: string) {
  return useQuery<Message[], Error, UIMessage[]>({
    queryKey: ["conversations", conversationId, "messages"],
    queryFn: () => conversationsApi.getMessages(conversationId),
    enabled: !!conversationId,
    select: (data) => convertToUIMessages(withoutRepeats(data)),
    networkMode: "always", // Without a connection it must fail, not wait: "Ask again" needs the result
    staleTime: 5000, // 5 seconds - short enough to get recent messages
    refetchOnMount: true, // Always check for updates on mount
  });
}

export function useDeleteConversation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (conversationId: string) => conversationsApi.delete(conversationId),
    onSuccess: (_, conversationId) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      queryClient.removeQueries({ queryKey: ["conversations", conversationId] });
      // The note went with the chat. It is written again from the other chats.
      queryClient.invalidateQueries({ queryKey: USER_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: NOTE_QUERY_KEY });
    },
    onError: (error) => {
      toast.error("Failed to delete conversation. Please try again.");
      console.error("Delete conversation error:", error);
    },
  });
}

export function useUpdateTitle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      conversationsApi.updateTitle(id, title),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      queryClient.invalidateQueries({ queryKey: ["conversations", id] });
    },
    onError: (error) => {
      toast.error("Failed to update title. Please try again.");
      console.error("Update title error:", error);
    },
  });
}

export function useToggleBookmark() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (conversationId: string) => conversationsApi.toggleBookmark(conversationId),
    onSuccess: (_, conversationId) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      queryClient.invalidateQueries({ queryKey: ["conversations", conversationId] });
    },
    onError: (error) => {
      toast.error("Failed to toggle bookmark. Please try again.");
      console.error("Toggle bookmark error:", error);
    },
  });
}

export function useCreateShare() {
  return useMutation({
    mutationFn: (conversationId: string) => conversationsApi.createShare(conversationId),
    onError: (error) => {
      toast.error("Failed to create share link. Please try again.");
      console.error("Create share error:", error);
    },
  });
}

export function usePublicShare(shareId: string) {
  return useQuery({
    queryKey: ["public-share", shareId],
    queryFn: async () => {
      const baseUrl = import.meta.env.VITE_API_URL || "https://api.talktojesustoday.com";
      const response = await fetch(`${baseUrl}/public/share/${shareId}`);

      if (!response.ok) {
        throw new APIError("Failed to fetch shared conversation", response.status);
      }

      const apiResponse = await response.json();
      return apiResponse.data;
    },
    enabled: !!shareId,
  });
}
