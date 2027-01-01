import { useQuery } from "@tanstack/react-query";
import { usersApi } from "../lib/api";
import { useAuth } from "../shared/hooks/use-auth";

export const USER_QUERY_KEY = ["user", "me"] as const;

export const useUser = () => {
  const { user: authUser } = useAuth();

  // Fetch user data
  const query = useQuery({
    queryKey: USER_QUERY_KEY,
    queryFn: () => usersApi.getMe(),
    enabled: !!authUser,
  });

  return {
    user: query.data ?? null,
    loading: query.isLoading,
    error: query.error,
  };
};
