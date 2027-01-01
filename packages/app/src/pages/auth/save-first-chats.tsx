import { Loader } from "@christianai/ui";
import { useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { conversationsApi } from "@/lib/api";
import { keepFirstChat, readFirstChats } from "@/lib/first-chats";
import { APIError } from "@/lib/query-client";

/** Saves one chat and gives its id. What the person did not send yet waits in the field of that chat. */
async function save(slug: string) {
  const { before, draft } = readFirstChats()[slug] ?? {};
  if (!before) return;
  try {
    const { id } = await conversationsApi.saveFirst(before);
    keepFirstChat(slug, {});
    keepFirstChat(id, { draft });
    return id;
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
}

/** Right after sign-in: saves what the person wrote before it, then opens the chat they came from. */
export function SaveFirstChats({ onDone }: { onDone: () => void }) {
  const { slug: current } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const slugs = Object.keys(readFirstChats());
    Promise.all(slugs.map(save)).then((ids) => {
      const id = current ? ids[slugs.indexOf(current)] : ids.find(Boolean);
      if (id) navigate(`/chats/${id}`, { replace: true });
      onDone();
    });
  }, [current, navigate, onDone]);

  return <Loader text="Saving your messages..." />;
}
