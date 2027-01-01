import { PREFERENCE_OPTIONS } from "@christianai/shared";
import { Button } from "@christianai/ui";
import { XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePreferences } from "@/hooks/use-preferences";

export function AskTone() {
  const { user } = usePreferences();
  return user && <Question key={user.id} seenKey={`asked-tone:${user.id}`} />;
}

/** Each account sees it once in this browser. */
function Question({ seenKey }: { seenKey: string }) {
  const { user, preferences, savePreference } = usePreferences();
  const [seen] = useState(() => !!localStorage.getItem(seenKey));
  const [closed, setClosed] = useState(false);
  const [chosen, setChosen] = useState(false);
  const { tone } = preferences;
  const ask = !tone && !seen && !closed;

  useEffect(() => {
    if (ask) localStorage.setItem(seenKey, "yes");
  }, [ask, seenKey]);

  if (chosen && tone)
    return (
      <p role="status" className="mt-auto text-sm text-muted-foreground">
        {user?.preferences?.tone ? "Saved" : "Saving"} for all your chats. Change it in{" "}
        <Link to="/profile" className="text-primary underline underline-offset-4">
          Preferences
        </Link>
        .
      </p>
    );
  if (!ask) return null;

  return (
    <section aria-labelledby="ask-tone" className="mt-auto">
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
