export const PREFERENCE_OPTIONS = {
  age_group: [
    { value: "child", label: "Child (simpler language)" },
    { value: "teen", label: "Teenager (relatable examples)" },
    { value: "adult", label: "Adult (deeper concepts)" },
    { value: "senior", label: "Senior (thoughtful approach)" },
  ] as const,
  tone: [
    { value: "warm", label: "Warm" },
    { value: "conversational", label: "Everyday" },
    { value: "formal", label: "Formal" },
  ] as const,
  bible_translation: [{ value: "KJV", label: "KJV (King James Version)" }] as const,
  theme: [
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
    { value: "system", label: "System" },
  ] as const,
} as const;

export type PreferenceOption = typeof PREFERENCE_OPTIONS;
export type PreferenceKey = keyof PreferenceOption;
