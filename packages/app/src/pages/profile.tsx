"use client";

import {
  PREFERENCE_OPTIONS,
  type PreferenceOptionItem,
  type UserPreferences,
} from "@christianai/shared";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@christianai/ui";
import { useState } from "react";
import { toast } from "sonner";
import { PreferencesDialog } from "../components/preferences-dialog";
import { usePreferences } from "../hooks/use-preferences";

export function ProfilePage() {
  const { user, loading, savePreferences } = usePreferences();
  const [dialogOpen, setDialogOpen] = useState(false);

  const handleSave = async (preferences: UserPreferences) => {
    try {
      await savePreferences(preferences);
      setDialogOpen(false);
      toast.success("Preferences saved");
    } catch (error) {
      toast.error("Preferences were not saved. Try again.");
      throw error; // Re-throw to let dialog handle error state
    }
  };

  const formatPreferenceValue = (key: string, value: string | undefined) => {
    if (!value) return "Not set";

    const option = PREFERENCE_OPTIONS[key as keyof typeof PREFERENCE_OPTIONS]?.find(
      (opt: PreferenceOptionItem) => opt.value === value,
    );

    return option?.label ?? "Not set";
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 font-display text-4xl font-extrabold tracking-tight">Preferences</h1>

      <div className="space-y-6">
        {/* User Info */}
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div>
                <span className="font-medium">Email:</span> {user?.email}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Preferences */}
        <Card>
          <CardHeader>
            <CardTitle>How you are spoken to</CardTitle>
            <CardDescription>Used in every chat, with Jesus and with everyone else</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className="font-medium">Preferred Pronouns:</span>{" "}
                  {formatPreferenceValue("pronouns", user?.preferences?.pronouns)}
                </div>
                <div>
                  <span className="font-medium">Age Group:</span>{" "}
                  {formatPreferenceValue("age_group", user?.preferences?.age_group)}
                </div>
                <div>
                  <span className="font-medium">Conversation Tone:</span>{" "}
                  {formatPreferenceValue("tone", user?.preferences?.tone)}
                </div>
                <div>
                  <span className="font-medium">Bible Translation:</span>{" "}
                  {formatPreferenceValue("bible_translation", user?.preferences?.bible_translation)}
                </div>
              </div>

              <div className="pt-4">
                <Button onClick={() => setDialogOpen(true)} disabled={loading}>
                  Change
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <PreferencesDialog
        open={dialogOpen}
        initialPreferences={user?.preferences ?? undefined}
        onSave={handleSave}
        onCancel={() => setDialogOpen(false)}
      />
    </main>
  );
}
