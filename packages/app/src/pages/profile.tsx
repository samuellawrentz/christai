import { PREFERENCE_OPTIONS, type PreferenceKey } from "@christianai/shared";
import { Button } from "@christianai/ui";
import { usePreferences } from "../hooks/use-preferences";
import { useTheme } from "../hooks/use-theme";

const QUESTIONS: [PreferenceKey, string, string?][] = [
  [
    "tone",
    "How should they speak to you?",
    "Used in every chat, with Jesus and with everyone else.",
  ],
  ["age_group", "How old are you?"],
  ["bible_translation", "Which Bible should they quote?"],
  ["theme", "Light or dark?"],
];

export function ProfilePage() {
  const { user, preferences, note, savePreference } = usePreferences();
  const { theme } = useTheme(preferences);

  const isChild = preferences.age_group === "child";
  const remembers = preferences.memory !== "off";

  const choose = (key: PreferenceKey, value: string) => {
    // A second tap takes the choice back. The colours always need one.
    const takeBack = key !== "theme" && preferences[key] === value;
    savePreference({ [key]: takeBack ? undefined : value });
  };

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <div>
        <h1 className="font-display text-4xl font-extrabold tracking-tight">Preferences</h1>
        <p className="mt-2 text-muted-foreground">
          You can leave all of this empty. A tap saves, a second tap takes it back.
        </p>
      </div>

      {QUESTIONS.map(([key, question, hint]) => {
        const chosen = preferences[key] ?? (key === "theme" ? theme : undefined);
        return (
          <fieldset key={key} disabled={!user}>
            <legend className="font-display text-xl font-bold">{question}</legend>
            {hint && <p className="text-muted-foreground">{hint}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {PREFERENCE_OPTIONS[key].map(({ value, label }) => (
                <Button
                  key={value}
                  variant={chosen === value ? "default" : "outline"}
                  aria-pressed={chosen === value}
                  onClick={() => choose(key, value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </fieldset>
        );
      })}

      <fieldset disabled={!user}>
        <legend className="font-display text-xl font-bold">What I remember about you</legend>
        {isChild ? (
          <p className="text-muted-foreground">
            You chose the age "Child" before. For it, memory is always off.
          </p>
        ) : (
          <>
            <p className="text-muted-foreground">
              {remembers
                ? "An AI writes this short note from your messages, so that a new chat does not start from zero. It can make mistakes. If you turn memory off, the note is deleted."
                : "Memory is off. A new chat uses nothing from earlier ones."}
            </p>
            {remembers && (
              <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-secondary px-4 py-3">
                {note || "Nothing yet. The note comes when you open the app again after a chat."}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {remembers && note && (
                <Button variant="outline" onClick={() => savePreference({ about_note: null })}>
                  Delete the note
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => savePreference({ memory: remembers ? "off" : "on" })}
              >
                {remembers ? "Turn memory off" : "Turn memory on"}
              </Button>
            </div>
          </>
        )}
      </fieldset>

      <p className="text-muted-foreground">Signed in as {user?.email}</p>
    </main>
  );
}
