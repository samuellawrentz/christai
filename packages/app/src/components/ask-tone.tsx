import { PREFERENCE_OPTIONS } from "@christianai/shared";
import { Button } from "@christianai/ui";
import { XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePreferences } from "@/hooks/use-preferences";

/** Holds the id of the account that saw the question: it comes only once. */
const KEY = "asked-tone";

export function AskTone() {
  const { user, savePreference } = usePreferences();
  const [seenBy] = useState(() => localStorage.getItem(KEY));
  const [closed, setClosed] = useState(false);
  const [chosen, setChosen] = useState(false);
  const tone = user?.preferences?.tone;
  const ask = !!user && !tone && seenBy !== user.id && !closed;

  useEffect(() => {
    if (ask) localStorage.setItem(KEY, user.id);
  }, [ask, user?.id]);

  if (chosen && tone)
    return (
      <p role="status" className="pb-3 text-sm text-muted-foreground">
        Saved for all your chats. Change it in{" "}
        <Link to="/profile" className="text-primary underline underline-offset-4">
          Preferences
        </Link>
        .
      </p>
    );
  if (!ask) return null;

  return (
    <section aria-labelledby="ask-tone" className="pb-3">
      <div className="flex items-center justify-between">
        <p id="ask-tone">How should I speak to you?</p>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close the question"
          onClick={() => setClosed(true)}
        >
          <XIcon className="text-muted-foreground" />
        </Button>
      </div>
      <div className="flex gap-2">
        {PREFERENCE_OPTIONS.tone.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              setChosen(true);
              savePreference({ tone: value });
            }}
            className="rounded-2xl rounded-br-none bg-secondary px-4 py-2 hover:bg-lemon hover:text-ink"
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
