import { Button, Input } from "@christianai/ui";
import { useEffect, useState } from "react";
import { Window } from "@/components/window";
import { useAuth } from "@/shared/hooks/use-auth";
import { getStart } from "./protected-route";

const isDev = window.location.hostname === "localhost";
// Google refuses sign-in inside the browsers of these apps.
export const refusedByGoogle = (userAgent: string) =>
  /FBAN|FBAV|Instagram|TikTok|musical_ly|Snapchat|; wv\)/.test(userAgent);
// Google sends people back with this when they cancel or something fails.
const signInFailed = () => /[?#&]error=/.test(window.location.search + window.location.hash);

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(() =>
    signInFailed() ? "You are not signed in yet. Press the button to try again." : "",
  );
  const inOtherApp = refusedByGoogle(navigator.userAgent);
  const { signIn, signUp, signInWithGoogle, loading: readingAddress } = useAuth();

  // Wait until the sign-in result is read from the address.
  useEffect(() => {
    if (readingAddress) return;
    // A reload must not show the old message again.
    if (signInFailed()) window.history.replaceState(window.history.state, "", "/");
    // "Open in Safari" takes the address along: keep the person and the line in it.
    if (inOtherApp) window.history.replaceState(window.history.state, "", getStart());
  }, [inOtherApp, readingAddress]);

  const run = async (action: () => Promise<{ error: Error | null }>, done = "") => {
    setLoading(true);
    setNotice("");
    const { error } = await action();
    setNotice(error ? error.message : done);
    // After a good start the browser is leaving for Google: keep the button off.
    if (error || action !== signInWithGoogle) setLoading(false);
  };

  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl content-center items-center gap-8 p-6 md:grid-cols-2 md:gap-16">
      <Window name="Jesus" className="mx-auto w-52 md:w-full" />
      <div className="space-y-5 text-center md:text-left">
        <h1 className="font-display text-5xl font-extrabold tracking-tight lg:text-7xl">
          Talk to Jesus
        </h1>
        <p className="text-lg">
          Write what is on your heart. An AI answers in his voice and points you to the Bible.
        </p>
        {inOtherApp && (
          <p>
            Google does not allow sign-in inside this app. Open this page in Safari or Chrome: look
            in the menu at the top or bottom of the screen.
          </p>
        )}
        <Button
          size="lg"
          className="h-12 w-full gap-3 text-base"
          disabled={loading}
          onClick={() => run(signInWithGoogle)}
        >
          <span className="rounded-full bg-white p-1">
            <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
          </span>
          {loading ? "Opening Google" : "Continue with Google"}
        </Button>
        <p className="text-muted-foreground">
          New here? The same button makes your account. It is free right now.
        </p>
        {notice && <p role="alert">{notice}</p>}

        {isDev && (
          <form
            className="space-y-3 border-t pt-5"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => signIn(email, password));
            }}
          >
            <p>Only on localhost</p>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              required
            />
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              minLength={6}
              required
            />
            <div className="flex gap-3">
              <Button type="submit" variant="outline" disabled={loading}>
                Sign in
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => run(() => signUp(email, password), "Check your email for the link.")}
              >
                Sign up
              </Button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
