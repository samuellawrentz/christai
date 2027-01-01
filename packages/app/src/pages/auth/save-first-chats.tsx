import { Loader } from "@christianai/ui";
import { useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { conversationsApi } from "@/lib/api";
import { keepFirstChat, readFirstChats } from "@/lib/first-chats";
import { APIError } from "@/lib/query-client";

/** Right after sign-in: saves what the person wrote before it, then opens the chat they came from. */
export function SaveFirstChats({ onDone }: { onDone: () => void }) {
  const { slug: current } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const save = async (slug: string, before: { chat: string; proof: string }, draft?: string) => {
      try {
        const { id } = await conversationsApi.saveFirst(before);
        if (current && slug !== current) return keepFirstChat(slug, { draft });
        keepFirstChat(slug, {});
        navigate(`/chats/${id}`, { replace: true, state: { initialMessage: draft } });
      } catch (error) {
        // The API never takes this copy, so trying again does not help.
        const refused = error instanceof APIError && [400, 422].includes(error.status ?? 0);
        if (refused) keepFirstChat(slug, { draft });
        toast.error(
          refused
            ? "Your first messages could not be saved."
            : "Your first messages are not in your chats yet. Reload the page to try again.",
        );
      }
    };

    Promise.all(
      Object.entries(readFirstChats()).map(
        ([slug, chat]) => chat?.before && save(slug, chat.before, chat.draft),
      ),
    ).then(onDone);
  }, [current, navigate, onDone]);

  return <Loader text="Saving your messages..." />;
}
