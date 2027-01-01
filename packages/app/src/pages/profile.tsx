import { PREFERENCE_OPTIONS, type PreferenceKey, type UserPreferences } from "@christianai/shared";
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
  const { user, savePreference } = usePreferences();
  const { setTheme } = useTheme(user?.preferences);

  const choose = (key: PreferenceKey, value: string) => {
    if (key === "theme") setTheme(value as NonNullable<UserPreferences["theme"]>);
    // A second tap takes the choice back. The colours always need one.
    const takeBack = key !== "theme" && user?.preferences?.[key] === value;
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
        const chosen = user?.preferences?.[key] ?? (key === "theme" ? "system" : undefined);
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

      <p className="text-muted-foreground">Signed in as {user?.email}</p>
    </main>
  );
}
