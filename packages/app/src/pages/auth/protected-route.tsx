import { isPerson } from "@christianai/shared/constants/people.ts";
import { Loader } from "@christianai/ui";
import { lazy, useEffect, useRef, useState } from "react";
import { Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import { forgetFirstChats, hasAnswers } from "@/lib/first-chats";
import { visitorsCanWrite } from "@/lib/turnstile";
import { useAuth } from "../../shared/hooks/use-auth";
import { SaveFirstChats } from "./save-first-chats";

const VisitorPage = lazy(() =>
  import("../chats/visitor").then((m) => ({ default: m.VisitorPage })),
);

const START_KEY = "start-at";

/** The new chat a visitor asked for before signing in, otherwise home. */
export const getStart = () => sessionStorage.getItem(START_KEY) ?? "/home";

export function ProtectedRoute() {
  const { userAuthenticated, loading } = useAuth();
  const { pathname, hash } = useLocation();
  const { slug } = useParams<{ slug: string }>();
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
    // After a sign-out the next person must not see what is still on the page.
    const visitor = visitorsCanWrite() && !wasSignedIn.current && isPerson(slug);
    if (visitor) return <VisitorPage key={slug} slug={slug} />;
    return <Navigate to="/" replace />;
  }

  if (!tried && hasAnswers()) {
    return <SaveFirstChats onDone={() => setTried(true)} />;
  }

  return <Outlet />;
}
