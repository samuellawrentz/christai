"use client";

import {
  PREFERENCE_OPTIONS,
  type PreferenceOptionItem,
  type UserPreferences,
} from "@christianai/shared";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@christianai/ui";
import { useEffect, useState } from "react";

const EMPTY_PREFERENCES: UserPreferences = {};

interface PreferencesDialogProps {
  open: boolean;
  initialPreferences?: UserPreferences;
  onSave: (preferences: UserPreferences) => Promise<void>;
  onCancel: () => void;
}

export function PreferencesDialog({
  open,
  initialPreferences = EMPTY_PREFERENCES,
  onSave,
  onCancel,
}: PreferencesDialogProps) {
  const [preferences, setPreferences] = useState<UserPreferences>(initialPreferences);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset form when dialog opens
  useEffect(() => {
    if (open) {
      setPreferences(initialPreferences);
      setError(null);
    }
  }, [open, initialPreferences]);

  const isFormValid = preferences.pronouns && preferences.age_group && preferences.tone;

  const handleSave = async () => {
    if (!isFormValid) return;

    setSaving(true);
    setError(null);

    try {
      await onSave(preferences);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save preferences");
    } finally {
      setSaving(false);
    }
  };

  const updatePreference = <K extends keyof UserPreferences>(key: K, value: UserPreferences[K]) => {
    setPreferences((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onCancel()} modal>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Your preferences</DialogTitle>
          <DialogDescription>They change how you are spoken to in every chat.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 py-4">
          {error && <div className="text-sm text-destructive">{error}</div>}

          <div className="grid gap-2">
            <Label htmlFor="pronouns">
              Preferred Pronouns <span className="text-destructive">*</span>
            </Label>
            <p className="text-sm text-muted-foreground">How we'll address you in conversations</p>
            <Select
              value={preferences.pronouns || ""}
              onValueChange={(value) =>
                updatePreference("pronouns", value as UserPreferences["pronouns"])
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select pronouns" />
              </SelectTrigger>
              <SelectContent>
                {PREFERENCE_OPTIONS.pronouns.map((option: PreferenceOptionItem) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="age-group">
              Age Group <span className="text-destructive">*</span>
            </Label>
            <p className="text-sm text-muted-foreground">Adjusts vocabulary and concepts used</p>
            <Select
              value={preferences.age_group || ""}
              onValueChange={(value) =>
                updatePreference("age_group", value as UserPreferences["age_group"])
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select age group" />
              </SelectTrigger>
              <SelectContent>
                {PREFERENCE_OPTIONS.age_group.map((option: PreferenceOptionItem) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="tone">
              Conversation Tone <span className="text-destructive">*</span>
            </Label>
            <p className="text-sm text-muted-foreground">The style of conversation and responses</p>
            <Select
              value={preferences.tone || ""}
              onValueChange={(value) => updatePreference("tone", value as UserPreferences["tone"])}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select conversation tone" />
              </SelectTrigger>
              <SelectContent>
                {PREFERENCE_OPTIONS.tone.map((option: PreferenceOptionItem) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="bible-translation">Preferred Bible Translation</Label>
            <p className="text-sm text-muted-foreground">When referencing Scripture passages</p>
            <Select
              value={preferences.bible_translation === "KJV" ? "KJV" : ""}
              onValueChange={(value) =>
                updatePreference("bible_translation", value as UserPreferences["bible_translation"])
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select Bible translation (optional)" />
              </SelectTrigger>
              <SelectContent>
                {PREFERENCE_OPTIONS.bible_translation.map((option: PreferenceOptionItem) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="theme">Theme</Label>
            <p className="text-sm text-muted-foreground">Choose your preferred theme</p>
            <Select
              value={preferences.theme || "system"}
              onValueChange={(value) =>
                updatePreference("theme", value as UserPreferences["theme"])
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select theme" />
              </SelectTrigger>
              <SelectContent>
                {PREFERENCE_OPTIONS.theme.map((option: PreferenceOptionItem) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!isFormValid || saving} className="min-w-[100px]">
            {saving ? "Saving" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
