import type { Conversation } from "@christianai/shared/types/api/models";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
} from "@christianai/ui";
import { MoreVertical, Star } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Window } from "@/components/window";
import {
  useConversations,
  useDeleteConversation,
  useToggleBookmark,
} from "@/hooks/use-conversations";

type FilterTab = "all" | "bookmarked";

export function ChatsListPage() {
  const [filter, setFilter] = useState<FilterTab>("all");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [conversationToDelete, setConversationToDelete] = useState<string | null>(null);

  const { data: conversationsResponse, isLoading, error } = useConversations();
  const deleteMutation = useDeleteConversation();
  const toggleBookmarkMutation = useToggleBookmark();

  const conversations = conversationsResponse ?? [];

  const filteredConversations = conversations.filter((conv: Conversation) => {
    if (filter === "bookmarked") return conv.is_bookmarked;
    return true;
  });

  const handleDeleteClick = (conversationId: string) => {
    setConversationToDelete(conversationId);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (conversationToDelete) {
      deleteMutation.mutate(conversationToDelete);
      setDeleteDialogOpen(false);
      setConversationToDelete(null);
    }
  };

  const handleToggleBookmark = (e: React.MouseEvent, conversationId: string) => {
    e.preventDefault();
    e.stopPropagation();
    toggleBookmarkMutation.mutate(conversationId);
  };

  if (isLoading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Skeleton className="h-8 w-64 mb-6" />
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="mb-6 font-display text-4xl font-extrabold tracking-tight">Your chats</h1>
        <p>Your chats did not load. Check your connection and reload.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 font-display text-4xl font-extrabold tracking-tight">Your chats</h1>

      <div className="flex gap-2 mb-6">
        <Button
          variant={filter === "all" ? "default" : "outline"}
          onClick={() => setFilter("all")}
          size="sm"
        >
          All
        </Button>
        <Button
          variant={filter === "bookmarked" ? "default" : "outline"}
          onClick={() => setFilter("bookmarked")}
          size="sm"
        >
          Bookmarked
        </Button>
      </div>

      {filteredConversations.length === 0 ? (
        <p>
          {filter === "bookmarked" ? (
            "No bookmarks yet. Use the star next to a chat to keep it here."
          ) : (
            <Link to="/home" className="text-primary underline underline-offset-4">
              Start your first chat
            </Link>
          )}
        </p>
      ) : (
        <div className="divide-y">
          {filteredConversations.map((conversation: Conversation) => (
            <div key={conversation.id} className="py-3">
              <div className="flex items-center gap-3">
                <Window
                  name={conversation.figures?.display_name ?? ""}
                  src={conversation.figures?.avatar_url}
                  className="w-10 shrink-0 border-2"
                />
                <Link to={`/chats/${conversation.id}`} className="flex-1 min-w-0">
                  <h3 className="truncate text-lg font-semibold">
                    {conversation.title ||
                      `Talk with ${conversation.figures?.display_name ?? "someone"}`}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {conversation.message_count} messages
                  </p>
                </Link>
                <div className="hidden text-sm text-muted-foreground flex-shrink-0 sm:block">
                  {new Date(conversation.updated_at).toLocaleDateString()}
                </div>
                <button
                  type="button"
                  onClick={(e) => handleToggleBookmark(e, conversation.id)}
                  className="rounded p-2 hover:bg-accent transition-colors flex-shrink-0"
                  aria-label={conversation.is_bookmarked ? "Remove bookmark" : "Add bookmark"}
                >
                  <Star
                    className={`w-5 h-5 ${
                      conversation.is_bookmarked
                        ? "fill-lemon text-ink dark:text-lemon"
                        : "text-muted-foreground"
                    }`}
                  />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="rounded p-2 hover:bg-accent transition-colors flex-shrink-0"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      aria-label="More options"
                    >
                      <MoreVertical className="w-5 h-5 text-muted-foreground" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleBookmarkMutation.mutate(conversation.id);
                      }}
                    >
                      {conversation.is_bookmarked ? "Unbookmark" : "Bookmark"}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDeleteClick(conversation.id);
                      }}
                      variant="destructive"
                    >
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogTitle>Delete this chat?</DialogTitle>
          <DialogDescription>You cannot get it back.</DialogDescription>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
