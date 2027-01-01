import type { UserPreferences } from "@christianai/shared/types/api/models";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usersApi } from "../lib/api";
import { USER_QUERY_KEY, useUser } from "./use-user";

const SAVING = ["save-preference"];

/** `preferences` already holds the choices that are still on their way to the API. */
export const usePreferences = () => {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const onTheirWay = useMutationState({
    filters: { mutationKey: SAVING, status: "pending" },
    select: ({ state }) => state.variables as UserPreferences,
  });

  const { mutate } = useMutation({
    mutationKey: SAVING,
    // The API replaces all preferences. So one request at a time, each built on what is saved now,
    // also from another device.
    scope: { id: "preferences" },
    mutationFn: async (change: UserPreferences) => {
      const { preferences } = await usersApi.getMe();
      return usersApi.updatePreferences({ ...preferences, ...change });
    },
    onSuccess: (saved) => queryClient.setQueryData(USER_QUERY_KEY, saved),
    onError: () => toast.error("Your choice was not saved. Try again."),
  });

  const preferences: UserPreferences = Object.assign({}, user?.preferences, ...onTheirWay);
  return { user, preferences, savePreference: mutate };
};
