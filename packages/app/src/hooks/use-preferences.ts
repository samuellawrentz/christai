import type { User, UserPreferences } from "@christianai/shared/types/api/models";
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
    // One after the other: the API replaces all preferences, so each request builds on the last.
    scope: { id: "preferences" },
    mutationFn: (change: UserPreferences) =>
      usersApi.updatePreferences({
        ...queryClient.getQueryData<User>(USER_QUERY_KEY)?.preferences,
        ...change,
      }),
    onSuccess: (saved) => queryClient.setQueryData(USER_QUERY_KEY, saved),
    onError: () => toast.error("Your choice was not saved. Try again."),
  });

  const preferences: UserPreferences = Object.assign({}, user?.preferences, ...onTheirWay);
  return { user, preferences, savePreference: mutate };
};
