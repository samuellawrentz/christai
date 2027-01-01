"use client";

import { Chat, useChat } from "@ai-sdk/react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Message,
  MessageContent,
  MessageResponse,
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@christianai/ui";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowDownIcon, CheckIcon, CopyIcon, Loader2, PencilIcon, ShareIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useStickToBottom } from "use-stick-to-bottom";
import { AskTone } from "@/components/ask-tone";
import { Window } from "@/components/window";
import {
  useConversation,
  useConversationMessages,
  useCreateShare,
  useUpdateTitle,
} from "@/hooks/use-conversations";
import { ChatLayout } from "@/layouts/chat-layout";
import { api } from "@/lib/api";
import { keepFirstChat, readFirstChats } from "@/lib/first-chats";
import { tellNoAnswer } from "@/lib/no-answer";
import { queryClient } from "@/lib/query-client";
import { supabase } from "@/lib/supabase";
import { hasNewAnswer, textOf } from "@/utils/message-adapter";

const transportWith = (fetchAnswer: typeof fetch) =>
  new DefaultChatTransport({
    fetch: fetchAnswer,
    api: `${api.baseUrl}/chats/converse`,
    headers: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return { Authorization: `Bearer ${session?.access_token}` };
    },
    prepareSendMessagesRequest: ({ messages, id, body }) => {
      const lastMessage = messages[messages.length - 1];
      const message = lastMessage?.parts?.find((part) => part.type === "text")?.text || "";
      return { body: { conversationId: id, message, ...(body || {}) } };
    },
  });

/** Kept in the cache: an answer goes on when the user looks at another chat and comes back. */
function openChat(id: string, messages: UIMessage[]) {
  const key = ["conversations", id, "chat"];
  /** HTTP status of the last message. 0: the browser got no response. */
  let httpStatus = 0;
  const chat =
    queryClient.getQueryData<Chat<UIMessage>>(key) ??
    new Chat({
      id,
      messages,
      transport: transportWith((async (url, init) => {
        const response = await fetch(url, init);
        httpStatus = response.status;
        return response;
      }) as typeof fetch),
      // The first answer also gives the chat its title.
      onFinish: ({ message, finishReason }) => {
        // The API sends the reason last: without it the answer broke off.
        if (!finishReason || !textOf(message).trim()) tellNoAnswer("member", httpStatus);
        httpStatus = 0;
        queryClient.invalidateQueries({ queryKey: ["conversations"], exact: true });
        queryClient.invalidateQueries({ queryKey: ["conversations", id] });
      },
    });
  // The cache drops what no page reads after five minutes, also during an answer.
  queryClient.setQueryDefaults(key, { gcTime: Number.POSITIVE_INFINITY });
  queryClient.setQueryData(key, chat);
  return chat;
}

export const ConversationPage = () => {
  const params = useParams<{ conversationId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const conversationId = params.conversationId;

  // Capture initial message once per conversationId - survives state clearing
  const initialMessageRef = useRef<{ [key: string]: string | undefined }>({});
  const stateMessage = (location.state as { initialMessage?: string })?.initialMessage;

  if (conversationId && stateMessage && initialMessageRef.current[conversationId] === undefined) {
    initialMessageRef.current[conversationId] = stateMessage;
  }

  // Clear router state to prevent back-button issues
  useEffect(() => {
    if (stateMessage) {
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [stateMessage, navigate, location.pathname]);

  if (!conversationId) {
    return <Navigate to="/home" replace />;
  }

  // Key by conversationId to force full remount on navigation
  return (
    <ConversationLoader
      key={conversationId}
      conversationId={conversationId}
      initialMessage={initialMessageRef.current[conversationId]}
      // Coming back to this chat must not send the message again.
      onInitialMessageSent={() => {
        initialMessageRef.current[conversationId] = "";
      }}
    />
  );
};

function ConversationLoader({
  conversationId,
  initialMessage,
  onInitialMessageSent,
}: Omit<ConversationCoreProps, "messagesData">) {
  const {
    data: messagesData,
    isLoading: msgsLoading,
    error,
  } = useConversationMessages(conversationId);

  if (error && !messagesData) {
    return (
      <div className="absolute inset-0 grid place-items-center">
        <p className="text-center">This chat did not load. Check your connection and reload.</p>
      </div>
    );
  }

  if (msgsLoading || !messagesData)
    return (
      <div className="absolute inset-0 grid place-items-center">
        <Loader2 className="animate-spin size-6" />
      </div>
    );

  return (
    <ConversationCore
      conversationId={conversationId}
      messagesData={messagesData}
      initialMessage={initialMessage}
      onInitialMessageSent={onInitialMessageSent}
    />
  );
}

interface ConversationCoreProps {
  conversationId: string;
  messagesData: UIMessage[];
  initialMessage?: string;
  onInitialMessageSent: () => void;
}

function ConversationCore({
  conversationId,
  messagesData,
  initialMessage,
  onInitialMessageSent,
}: ConversationCoreProps) {
  const [input, setInput] = useState(() => readFirstChats()[conversationId]?.draft ?? "");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareLink, setShareLink] = useState("");
  const [copied, setCopied] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const initialMessageSentRef = useRef(false);

  const stickToBottomInstance = useStickToBottom();
  const { data: conversation, isLoading: convLoading } = useConversation(conversationId);

  const updateTitle = useUpdateTitle();
  const createShare = useCreateShare();

  const [chat] = useState(() => openChat(conversationId, messagesData));
  const { messages, sendMessage, regenerate, status, setMessages, clearError } = useChat({ chat });
  const { refetch, isFetching } = useConversationMessages(conversationId);
  const busy = status === "submitted" || status === "streaming";
  const lastMessage = messages.at(-1);
  const answered = lastMessage?.role === "assistant" && !!textOf(lastMessage).trim();
  const waiting = busy && !answered;
  const answers = messages.filter((m) => m.role === "assistant" && textOf(m).trim()).length;
  const noAnswer = !busy && !!lastMessage && (status === "error" || !answered);

  // Sync messages imperatively when data changes — useChat's messages prop is initialization-only
  useEffect(() => {
    // A refetch can be older than the last answer: never go back to fewer messages.
    const shown = chat.messages;
    if (!busy && (messagesData.length >= shown.length || hasNewAnswer(messagesData, shown))) {
      setMessages(messagesData);
      clearError();
    }
  }, [busy, chat, messagesData, setMessages, clearError]);

  // The answer can be saved although it did not arrive. Then the effect above shows it.
  const askAgain = async () => {
    const questions = () => chat.messages.filter(({ role }) => role === "user").length;
    const before = questions();
    const { data, isError } = await refetch();
    if (questions() !== before) return; // The user wrote something new in the meantime.
    if (isError || !data) {
      toast.error("No connection. Please try again.");
    } else if (!hasNewAnswer(data, chat.messages)) {
      regenerate();
    }
  };

  // Send initial message once
  useEffect(() => {
    if (initialMessage && !initialMessageSentRef.current) {
      initialMessageSentRef.current = true;
      onInitialMessageSent();
      sendMessage({ text: initialMessage });
    }
  }, [initialMessage, onInitialMessageSent, sendMessage]);

  // Title editing handlers
  const startEditingTitle = () => {
    setEditedTitle(conversation?.title || "");
    setIsEditingTitle(true);
    setTimeout(() => titleInputRef.current?.focus(), 0);
  };

  const saveTitle = () => {
    const trimmed = editedTitle.trim();
    if (trimmed && trimmed !== conversation?.title) {
      updateTitle.mutate({ id: conversationId, title: trimmed });
    }
    setIsEditingTitle(false);
  };

  const cancelEditTitle = () => {
    setIsEditingTitle(false);
    setEditedTitle("");
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveTitle();
    } else if (e.key === "Escape") {
      cancelEditTitle();
    }
  };

  // Share handlers
  const handleShare = async () => {
    try {
      const share = await createShare.mutateAsync(conversationId);
      const link = `${window.location.origin}/share/${share.share_token}`;
      setShareLink(link);
      setShareDialogOpen(true);
    } catch {
      // Error toast handled by hook
    }
  };

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy link");
    }
  };

  const handleSubmit = async (message: { text: string }) => {
    if (!message.text?.trim() || busy) return;

    sendMessage({ text: message.text });
    setInput("");
    keepFirstChat(conversationId, {});
  };

  if (convLoading) return null;

  const name = conversation?.figures?.display_name ?? "";
  const src = conversation?.figures?.avatar_url;

  return (
    <ChatLayout name={name} src={src} lit={waiting}>
      {/* Header */}
      <header className="flex items-center gap-3 py-3">
        <Window name={name} src={src} lit={waiting} className="w-9 shrink-0 border-2 lg:hidden" />
        <div className="flex flex-col flex-1 min-w-0">
          {isEditingTitle ? (
            <Input
              ref={titleInputRef}
              value={editedTitle}
              onChange={(e) => setEditedTitle(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={handleTitleKeyDown}
              aria-label="Chat title"
              className="h-9"
            />
          ) : (
            <button
              type="button"
              onClick={startEditingTitle}
              className="group flex min-w-0 items-center gap-2 text-left"
            >
              <h1 className="truncate font-display text-lg font-bold">
                {conversation?.title || `Talk with ${name}`}
              </h1>
              <PencilIcon
                className="size-4 shrink-0 text-muted-foreground"
                aria-label="Change title"
              />
            </button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Share this chat"
          onClick={handleShare}
          disabled={createShare.isPending}
        >
          {createShare.isPending ? (
            <Loader2 className="animate-spin" />
          ) : (
            <ShareIcon className="text-muted-foreground" />
          )}
        </Button>
      </header>

      {/* Share Dialog */}
      <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Share conversation</DialogTitle>
            <DialogDescription>Anyone with this link can view this conversation.</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input readOnly value={shareLink} className="flex-1" />
            <Button size="icon" aria-label="Copy link" onClick={copyShareLink}>
              {copied ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Chat container */}
      <div
        ref={stickToBottomInstance.scrollRef}
        className="relative flex-1 min-h-0 overflow-y-auto pr-4 -mr-4"
      >
        <div ref={stickToBottomInstance.contentRef} className="flex flex-col gap-6 py-6 min-h-full">
          {messages.map((message) => {
            const textContent = textOf(message);
            return textContent ? (
              <Message key={message.id} from={message.role}>
                <MessageContent>
                  <MessageResponse>{textContent}</MessageResponse>
                </MessageContent>
              </Message>
            ) : null;
          })}
          {waiting && (
            <p role="status" className="text-muted-foreground">
              {name} is answering
            </p>
          )}
          {noAnswer && (
            <div role="alert" className="flex flex-wrap items-center gap-3">
              {answered ? "The answer was cut off." : "No answer came back."}
              <Button variant="outline" onClick={askAgain} disabled={isFetching}>
                Ask again
              </Button>
            </div>
          )}
          {/* In here, so that the chat scrolls up for it and it covers no words. */}
          {status === "ready" && answered && answers >= 3 && <AskTone />}
        </div>
        {!stickToBottomInstance.isAtBottom && (
          <button
            className="sticky bottom-4 left-[50%] translate-x-[-50%] rounded-full bg-background border border-border hover:bg-accent hover:text-accent-foreground h-10 w-10 flex items-center justify-center"
            onClick={() => stickToBottomInstance.scrollToBottom()}
            type="button"
            aria-label="Scroll to bottom"
          >
            <ArrowDownIcon className="size-4" />
          </button>
        )}
      </div>

      {/* Input */}
      <div className="pb-4 pt-2">
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setInput(e.target.value)}
              placeholder={`Write to ${name}`}
              aria-label={`Write to ${name}`}
              maxLength={4000}
            />
          </PromptInputBody>
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit aria-label="Send" status={status} disabled={!input.trim() || busy} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </ChatLayout>
  );
}
