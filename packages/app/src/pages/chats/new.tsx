import {
  Button,
  cn,
  Loader,
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@christianai/ui";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Window } from "@/components/window";
import { useCreateConversation } from "@/hooks/use-conversations";
import { useFigure } from "@/hooks/use-figures";
import { usePreferences } from "@/hooks/use-preferences";
import { ChatLayout } from "@/layouts/chat-layout";
import { keepFirstChat, readFirstChats } from "@/lib/first-chats";

// The same six lines as the window on the landing page.
const TO_JESUS = [
  "I’m worn out.",
  "I’m afraid of what’s coming.",
  "Can I still be forgiven?",
  "I lost someone I love.",
  "I feel alone.",
  "I don’t know how to pray.",
];
const TO_OTHERS = [
  "Tell me your story.",
  "When were you afraid?",
  "What did God ask of you?",
  "What did you get wrong?",
];

export function NewConversationPage() {
  const { slug = "jesus" } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  // The line a visitor picked on the landing page waits in the field until they send it.
  // It is personal, so it comes after the #: no server or log gets that part of an address.
  const picked = new URLSearchParams(useLocation().hash.slice(1)).get("say") ?? "";
  const [input, setInput] = useState(
    () => readFirstChats()[slug]?.draft ?? (TO_JESUS.includes(picked) ? picked : ""),
  );
  const [starting, setStarting] = useState("");
  const { data: figure, isError, refetch } = useFigure(slug);
  const { loading: userLoading, hasPreferences } = usePreferences();
  const createConversation = useCreateConversation();

  const isJesus = slug === "jesus";
  const name = isJesus ? "Jesus" : (figure?.display_name ?? "");
  const src = `/images/${slug}.webp`;

  // The chat page sends the first message, so have it ready before the user submits.
  useEffect(() => {
    import("./[id]").catch(() => {});
  }, []);

  const start = async (text: string) => {
    if (!text.trim() || starting) return;
    setStarting(text);
    const person = figure ?? (await refetch()).data;
    if (!person) {
      setStarting("");
      toast.error("No connection to the server. Your message was not sent.");
      return;
    }
    createConversation.mutate(person, {
      onError: () => setStarting(""),
      onSuccess: ({ id }) => {
        keepFirstChat(slug, { ...readFirstChats()[slug], draft: undefined });
        navigate(`/chats/${id}`, { replace: true, state: { initialMessage: text } });
      },
    });
  };

  if (!figure && !isJesus) {
    if (!isError) return <Loader text="Loading..." />;
    return (
      <main className="grid h-full place-content-center justify-items-center gap-4 p-4 text-center">
        <p>This person did not load.</p>
        <Button onClick={() => refetch()}>Try again</Button>
        <Link to="/figures" className="text-primary underline underline-offset-4">
          See everyone you can talk to
        </Link>
      </main>
    );
  }

  return (
    <ChatLayout name={name} src={src} lit={!!starting}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-h-full flex-col justify-end gap-6 py-4 lg:justify-center">
          <Window name={name} src={src} lit={!!starting} className="mx-auto w-44 lg:hidden" />
          <h1 className="text-balance text-center font-display text-4xl font-extrabold tracking-tight lg:text-left lg:text-6xl">
            {isJesus ? "What’s on your heart?" : `Talk to ${name}`}
          </h1>
          <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
            {(isJesus ? TO_JESUS : TO_OTHERS).map((line) => (
              <button
                key={line}
                type="button"
                onClick={() => start(line)}
                disabled={!!starting}
                className={cn(
                  "rounded-2xl rounded-br-none bg-secondary px-4 py-2 text-left hover:bg-lemon hover:text-ink",
                  starting === line && "bg-lemon text-ink",
                )}
              >
                {line}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-2 pb-4 pt-2 lg:pb-10">
        <PromptInput onSubmit={({ text }) => start(text)}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Write to ${name}`}
              aria-label={`Write to ${name}`}
              maxLength={4000}
            />
          </PromptInputBody>
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit aria-label="Send" disabled={!input.trim() || !!starting} />
          </PromptInputFooter>
        </PromptInput>
        <p className="text-center text-sm text-muted-foreground lg:text-left">
          An AI answers. Check what it says against your Bible.{" "}
          {!userLoading && !hasPreferences && (
            <Link to="/profile" className="text-primary underline underline-offset-4">
              Choose how it speaks to you
            </Link>
          )}
        </p>
      </div>
    </ChatLayout>
  );
}
