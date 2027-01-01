"use client";

import { Button, Message, MessageContent, MessageResponse, ScrollArea } from "@christianai/ui";
import type { UIMessage } from "ai";
import { ArrowDownIcon, Loader2 } from "lucide-react";
import { useParams } from "react-router-dom";
import { useStickToBottom } from "use-stick-to-bottom";
import { Window } from "@/components/window";
import { usePublicShare } from "@/hooks/use-conversations";

type ShareConversation = {
  id: string;
  title?: string;
  figures?: {
    id: number;
    display_name: string;
    avatar_url?: string;
    slug?: string;
  };
};

type ShareMessage = {
  id: string;
  role: string;
  content: string;
  timestamp: string;
};

export const SharePage = () => {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const stickToBottomInstance = useStickToBottom();

  const { data: shareData, isLoading, error } = usePublicShare(token || "");

  if (isLoading) {
    return (
      <div className="absolute inset-0 grid place-items-center">
        <Loader2 className="animate-spin size-6" />
      </div>
    );
  }

  if (error || !shareData) {
    return (
      <div className="absolute inset-0 grid place-items-center px-4">
        <div className="text-center space-y-4">
          <h1 className="text-2xl font-semibold text-foreground">Share not found</h1>
          <p className="text-muted-foreground">
            This conversation doesn't exist or is no longer available.
          </p>
          <Button asChild>
            <a href="/">Go to Homepage</a>
          </Button>
        </div>
      </div>
    );
  }

  const conversation = shareData.conversations as ShareConversation;
  const figure = conversation?.figures;
  const messages: UIMessage[] = (shareData.messages || []).map((msg: ShareMessage) => ({
    id: msg.id,
    role: msg.role as "user" | "assistant" | "system",
    parts: [
      {
        type: "text" as const,
        text: msg.content,
        state: "done" as const,
      },
    ],
  }));

  return (
    <main className="max-w-4xl w-full mx-auto px-4 py-8 h-screen flex flex-col">
      {/* Header */}
      <header className="flex items-center gap-3 pb-6 border-b border-border">
        <Window
          name={figure?.display_name ?? ""}
          src={figure?.avatar_url}
          className="w-12 shrink-0 border-2"
        />
        <div className="flex flex-col flex-1">
          <h1 className="font-display text-2xl font-bold">
            {conversation?.title ||
              `Talk with ${figure?.display_name ?? "a person from the Bible"}`}
          </h1>
          <span className="text-sm text-muted-foreground">{figure?.display_name}</span>
        </div>
      </header>

      {/* Messages container */}
      <ScrollArea ref={stickToBottomInstance.scrollRef} className="flex-1 my-6">
        <div ref={stickToBottomInstance.contentRef} className="flex flex-col gap-8 p-4 min-h-full">
          {messages.length === 0 ? (
            <div className="text-center text-muted-foreground py-12">
              No messages in this conversation yet.
            </div>
          ) : (
            messages.map((message) => {
              const textContent = message.parts.find((part) => part.type === "text")?.text || "";
              return (
                <Message key={message.id} from={message.role}>
                  <MessageContent>
                    <MessageResponse>{textContent}</MessageResponse>
                  </MessageContent>
                </Message>
              );
            })
          )}
        </div>
        {!stickToBottomInstance.isAtBottom && (
          <button
            className="absolute bottom-4 left-[50%] translate-x-[-50%] rounded-full bg-background border border-border hover:bg-accent hover:text-accent-foreground h-10 w-10 flex items-center justify-center"
            onClick={() => stickToBottomInstance.scrollToBottom()}
            type="button"
            aria-label="Scroll to bottom"
          >
            <ArrowDownIcon className="size-4" />
          </button>
        )}
      </ScrollArea>

      {/* CTA Footer */}
      <footer className="mt-auto pt-6 border-t border-border">
        <div className="rounded-2xl bg-secondary p-6 text-center">
          <h2 className="mb-2 font-display text-2xl font-bold">What would you say?</h2>
          <p className="text-muted-foreground text-sm mb-4">
            An AI answered in this chat. Start your own with {figure?.display_name}.
          </p>
          <Button asChild size="lg">
            <a href={figure?.slug ? `/chats/new/${figure.slug}` : "/home"}>Start a chat</a>
          </Button>
        </div>
      </footer>
    </main>
  );
};
