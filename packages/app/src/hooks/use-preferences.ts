import type { UserPreferences } from "@christianai/shared/types/api/models";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usersApi } from "../lib/api";
import { USER_QUERY_KEY, useUser } from "./use-user";

const SAVING = ["save-preference"];
type Change = UserPreferences & { about_note?: null };

/** `preferences` already holds the choices that are still on their way to the API. */
export const usePreferences = () => {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const onTheirWay = useMutationState({
    filters: { mutationKey: SAVING, status: "pending" },
    select: ({ state }) => state.variables as Change,
  });

  const { mutate } = useMutation({
    mutationKey: SAVING,
    // The API replaces all preferences. So one request at a time, each built on what is saved now,
    // also from another device.
    scope: { id: "preferences" },
    mutationFn: async ({ about_note, ...change }: Change) => {
      const { preferences } = await usersApi.getMe();
      return usersApi.updatePreferences({ ...preferences, ...change }, { about_note });
    },
    onSuccess: (saved) => queryClient.setQueryData(USER_QUERY_KEY, saved),
    // Light or dark can stay on this device, so that message is about the account.
    onError: (_, change) =>
      toast.error(
        "theme" in change
          ? "Light or dark was not saved to your account. Try again."
          : "Your choice was not saved. Try again.",
      ),
  });

  const { about_note, ...preferences }: Change = Object.assign(
    {},
    user?.preferences,
    ...onTheirWay,
  );
  const note = about_note === null ? null : user?.about_note;
  return { user, preferences, note, savePreference: mutate };
};
