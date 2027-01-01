import { Button, Input } from "@christianai/ui";
import { useEffect, useState } from "react";
import { GoogleButton } from "@/components/google-button";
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
        <GoogleButton loading={loading} onClick={() => run(signInWithGoogle)} />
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
