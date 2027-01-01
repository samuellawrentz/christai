import { Chat, useChat } from "@ai-sdk/react";
import { PEOPLE, type PersonSlug } from "@christianai/shared/constants/people.ts";
import {
  Message,
  MessageContent,
  MessageResponse,
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@christianai/ui";
import { DefaultChatTransport } from "ai";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useStickToBottom } from "use-stick-to-bottom";
import { GoogleButton } from "@/components/google-button";
import { Brand } from "@/components/layout/brand";
import { Opening, TO_JESUS } from "@/components/opening";
import { ChatLayout } from "@/layouts/chat-layout";
import { api } from "@/lib/api";
import { keepFirstChat, readAnswered, readFirstChats, type SignedMessage } from "@/lib/first-chats";
import { tellNoAnswer } from "@/lib/no-answer";
import { startCheck } from "@/lib/turnstile";
import { refusedByGoogle } from "@/pages/auth/login";
import { useAuth } from "@/shared/hooks/use-auth";
import { textOf } from "@/utils/message-adapter";

const FREE_ANSWERS = 2;
// Inside another app Google refuses sign-in, and Safari or Chrome cannot see this tab's messages.
const SIGN_IN = refusedByGoogle(navigator.userAgent)
  ? "To keep talking, open this page in Safari or Chrome and sign in there."
  : "Sign in to keep talking. Your messages come with you.";
/** The API sends one of these reasons when it does not answer. */
const REASONS: Record<string, string> = {
  "sign-in": SIGN_IN,
  off: SIGN_IN,
  day: "Today’s free messages are used up. Sign in with Google to send this one.",
  check: "We could not check that a person wrote this. Send it again, or sign in.",
  busy: "Many people are writing right now. Wait a minute and send it again, or sign in.",
};

/** Two answers for someone without an account. The chat stays in this tab until they sign in. */
export function VisitorPage({ slug }: { slug: PersonSlug }) {
  const name = PEOPLE[slug];
  const src = `/images/${slug}.webp`;
  const navigate = useNavigate();
  const { signInWithGoogle } = useAuth();
  const picked = new URLSearchParams(useLocation().hash.slice(1)).get("say") ?? "";
  // After a reload the picked line can already have its answer.
  const isNew = !readFirstChats()[slug]?.before;
  const [input, setInput] = useState(
    () => readFirstChats()[slug]?.draft ?? (isNew && TO_JESUS.includes(picked) ? picked : ""),
  );
  const [problem, setProblem] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [clickNeeded, setClickNeeded] = useState(false);
  const checkBox = useRef<HTMLDivElement>(null);
  const check = useRef<ReturnType<typeof startCheck>>(null);
  const left = useRef(false);
  /** HTTP status of the last message. 0: the browser got no response. */
  const httpStatus = useRef(0);
  const { scrollRef, contentRef } = useStickToBottom();

  const [chat] = useState(
    () =>
      new Chat<SignedMessage>({
        messages: readAnswered(slug),
        transport: new DefaultChatTransport({
          api: `${api.baseUrl}/public/chat`,
          // The API counts the messages in a cookie.
          credentials: "include",
          fetch: (async (url, init) => {
            const response = await fetch(url, init);
            httpStatus.current = response.status;
            return response;
          }) as typeof fetch,
          prepareSendMessagesRequest: async ({ messages }) => ({
            body: {
              slug,
              message: textOf(messages.at(-1)!),
              before: readFirstChats()[slug]?.before,
              token: await check.current?.token(),
            },
          }),
        }),
      }),
  );
  const { messages, status } = useChat({ chat });
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const waiting = busy && !(last?.role === "assistant" && textOf(last).trim());
  const finished = !busy && messages.length >= FREE_ANSWERS * 2;

  useEffect(() => {
    if (!checkBox.current || chat.messages.length >= FREE_ANSWERS * 2) return;
    left.current = false;
    check.current = startCheck(checkBox.current, setClickNeeded);
    return () => {
      check.current?.stop();
      left.current = true;
    };
  }, [chat]);

  // `typed` is the person's own text when they pick a line instead. It stays in the field.
  const send = async (text: string, typed = "") => {
    if (!text.trim() || busy) return;
    const earlier = chat.messages;
    const before = readFirstChats()[slug]?.before;
    setInput(typed);
    setProblem("");
    httpStatus.current = 0;
    keepFirstChat(slug, { before, draft: typed || text });
    await chat.sendMessage({ text });
    const signed = chat.messages.at(-1)?.metadata;
    const reason = chat.error?.message ?? "";
    // A refusal by the API is not a fault. The check can also fail here, before anything is sent.
    if (!signed && !(httpStatus.current && REASONS[reason])) {
      tellNoAnswer("visitor", reason === "check" ? "check" : httpStatus.current);
    }
    // A late answer must not replace what the visitor writes when they come back.
    if (left.current) return;

    // Not earlier: the check can show a box, which would push the answer up while it is being read.
    if (signed && chat.messages.length >= FREE_ANSWERS * 2) check.current?.stop();
    else check.current?.again();
    if (signed) return keepFirstChat(slug, { before: signed, draft: typed || undefined });
    // Without our signature the answer cannot come along after sign-in: the text goes back to the field.
    chat.messages = earlier;
    setInput(typed || text);
    setProblem(
      REASONS[reason] ?? `No answer came back. Send it again. (Code ${httpStatus.current})`,
    );
  };

  const write = (text: string) => {
    setInput(text);
    keepFirstChat(slug, { ...readFirstChats()[slug], draft: text });
  };

  const signIn = async () => {
    // The sign-in page explains what to do there.
    if (refusedByGoogle(navigator.userAgent)) return navigate("/");
    setLeaving(true);
    const { error } = await signInWithGoogle();
    if (!error) return;
    setLeaving(false);
    toast.error(error.message);
  };

  return (
    <div className="flex h-dvh flex-col">
      <header className="mx-auto flex h-14 w-full max-w-6xl shrink-0 items-center justify-between px-4 lg:px-8">
        <Brand />
        <Link to="/" className="py-2 text-primary underline underline-offset-4">
          Sign in
        </Link>
      </header>
      <div className="min-h-0 flex-1">
        <ChatLayout name={name} src={src} lit={waiting}>
          {messages.length === 0 ? (
            <Opening
              name={name}
              src={src}
              sending=""
              onPick={(line) => send(line, [line, picked].includes(input) ? "" : input)}
            />
          ) : (
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div ref={contentRef} className="flex flex-col gap-6 py-6">
                <h1 className="font-display text-lg font-bold">Talk to {name}</h1>
                {messages.map((message) => {
                  const text = textOf(message);
                  return text ? (
                    <Message key={message.id} from={message.role}>
                      <MessageContent>
                        <MessageResponse>{text}</MessageResponse>
                      </MessageContent>
                    </Message>
                  ) : null;
                })}
                {waiting && (
                  <p role="status" className="text-muted-foreground">
                    {clickNeeded
                      ? "Please tick the box below, then your message is sent."
                      : `${name} is answering`}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="space-y-3 pb-4 pt-2 lg:pb-10">
            {(finished || problem) && (
              <>
                <p role="alert">{finished ? SIGN_IN : problem}</p>
                <GoogleButton loading={leaving} onClick={signIn} />
              </>
            )}
            {!finished && (
              <PromptInput onSubmit={({ text }) => send(text)}>
                <PromptInputBody>
                  <PromptInputTextarea
                    value={input}
                    onChange={(e) => write(e.target.value)}
                    placeholder={`Write to ${name}`}
                    aria-label={`Write to ${name}`}
                    maxLength={1000}
                    readOnly={busy}
                  />
                </PromptInputBody>
                <PromptInputFooter className="justify-end">
                  <PromptInputSubmit
                    aria-label="Send"
                    status={status === "error" ? "ready" : status}
                    disabled={!input.trim() || busy}
                  />
                </PromptInputFooter>
              </PromptInput>
            )}
            <div ref={checkBox} />
            <p className="text-center text-sm text-muted-foreground lg:text-left">
              An AI answers. Check what it says against your Bible.
            </p>
          </div>
        </ChatLayout>
      </div>
    </div>
  );
}
