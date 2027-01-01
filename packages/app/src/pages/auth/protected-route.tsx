import { Loader } from "@christianai/ui";
import { useEffect, useRef } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../shared/hooks/use-auth";

const START_KEY = "start-at";

/** The new chat a visitor asked for before signing in, otherwise home. */
export const getStart = () => sessionStorage.getItem(START_KEY) ?? "/home";

export function ProtectedRoute() {
  const { userAuthenticated, loading } = useAuth();
  const { pathname, search } = useLocation();
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (loading) return;
    // Someone who just signed out did not ask for this page: the next person starts at home.
    const asked = !(userAuthenticated || wasSignedIn.current) && pathname.startsWith("/chats/new/");
    if (asked) sessionStorage.setItem(START_KEY, pathname + search);
    else sessionStorage.removeItem(START_KEY);
    wasSignedIn.current = userAuthenticated;
  }, [loading, userAuthenticated, pathname, search]);

  if (loading) {
    return <Loader text="Loading..." />;
  }

  if (!userAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
