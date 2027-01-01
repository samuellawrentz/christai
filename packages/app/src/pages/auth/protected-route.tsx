import { Loader } from "@christianai/ui";
import { useEffect, useRef, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { forgetFirstChats, hasAnswers } from "@/lib/first-chats";
import { useAuth } from "../../shared/hooks/use-auth";
import { SaveFirstChats } from "./save-first-chats";

const START_KEY = "start-at";

/** The new chat a visitor asked for before signing in, otherwise home. */
export const getStart = () => sessionStorage.getItem(START_KEY) ?? "/home";

export function ProtectedRoute() {
  const { userAuthenticated, loading } = useAuth();
  const { pathname, hash } = useLocation();
  const wasSignedIn = useRef(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (loading) return;
    // Someone who just signed out did not ask for this page: the next person starts at home.
    const asked = !(userAuthenticated || wasSignedIn.current) && pathname.startsWith("/chats/new/");
    if (asked) sessionStorage.setItem(START_KEY, pathname + hash);
    else sessionStorage.removeItem(START_KEY);
    if (wasSignedIn.current && !userAuthenticated) forgetFirstChats();
    wasSignedIn.current = userAuthenticated;
  }, [loading, userAuthenticated, pathname, hash]);

  if (loading) {
    return <Loader text="Loading..." />;
  }

  if (!userAuthenticated) {
    return <Navigate to="/" replace />;
  }

  if (!tried && hasAnswers()) {
    return <SaveFirstChats onDone={() => setTried(true)} />;
  }

  return <Outlet />;
}
