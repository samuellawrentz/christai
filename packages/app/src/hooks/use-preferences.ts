import type { User, UserPreferences } from "@christianai/shared/types/api/models";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usersApi } from "../lib/api";
import { USER_QUERY_KEY, useUser } from "./use-user";

export const usePreferences = () => {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const readSaved = () => queryClient.getQueryData<User>(USER_QUERY_KEY)?.preferences ?? {};
  const show = (change: UserPreferences) =>
    queryClient.setQueryData<User>(
      USER_QUERY_KEY,
      (now) => now && { ...now, preferences: { ...now.preferences, ...change } },
    );

  const { mutate } = useMutation({
    // One after the other: the API replaces all preferences, so a late first tap would undo the second.
    scope: { id: "preferences" },
    mutationFn: (_change: UserPreferences) => usersApi.updatePreferences(readSaved()),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: USER_QUERY_KEY });
      const saved = readSaved();
      show(change);
      const keys = Object.keys(change) as (keyof UserPreferences)[];
      return Object.fromEntries(keys.map((key) => [key, saved[key]])) as UserPreferences;
    },
    onError: (_error, _change, before) => {
      if (before) show(before);
      toast.error("Your choice was not saved. Try again.");
    },
  });

  return { user, savePreference: mutate };
};
