import { Button, Loader } from "@christianai/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import React, { type ComponentType, lazy, type ReactNode, Suspense, useEffect } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { useTheme } from "./hooks/use-theme";
import { useUser } from "./hooks/use-user";
import { queryClient } from "./lib/query-client";
import { LoginPage } from "./pages/auth/login";
import { ProtectedRoute } from "./pages/auth/protected-route";
import { useAuth, useInitAuth } from "./shared/hooks/use-auth";
import "./index.css";

// A tab from before a deploy asks for files that are gone. Reload to get the new ones, at most once a minute.
// Never over a draft the user is typing: the page itself is still fine then.
window.addEventListener("vite:preloadError", () => {
  if (document.querySelector("textarea")?.value) return;
  if (Date.now() - Number(sessionStorage.getItem("reloaded-at")) < 60_000) return;
  sessionStorage.setItem("reloaded-at", String(Date.now()));
  window.location.reload();
});

// "/" sends a signed-in user, or one coming back from Google, to /home.
const signedIn =
  Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key)) ||
  /access_token|code=/.test(window.location.hash + window.location.search);
const startPath = window.location.pathname === "/" && signedIn ? "/home" : window.location.pathname;

// Starts the download at once when the address already matches, so layout and page load side by side.
function lazyAt(path: RegExp, load: () => Promise<{ default: ComponentType }>) {
  if (path.test(startPath)) load().catch(() => {});
  return lazy(load);
}

const SignupPage = lazyAt(/^\/signup/, () =>
  import("./pages/auth/signup").then((m) => ({ default: m.SignupPage })),
);
const ConversationPage = lazyAt(/^\/chats\/(?!new\/)./, () =>
  import("./pages/chats/[id]").then((m) => ({ default: m.ConversationPage })),
);
const ChatsListPage = lazyAt(/^\/chats\/?$/, () =>
  import("./pages/chats/index").then((m) => ({ default: m.ChatsListPage })),
);
const NewConversationPage = lazyAt(/^\/chats\/new\//, () =>
  import("./pages/chats/new").then((m) => ({ default: m.NewConversationPage })),
);
const FiguresPage = lazyAt(/^\/figures/, () =>
  import("./pages/figures").then((m) => ({ default: m.FiguresPage })),
);
const HomePage = lazyAt(/^\/home/, () =>
  import("./pages/home").then((m) => ({ default: m.HomePage })),
);
const ProfilePage = lazyAt(/^\/profile/, () =>
  import("./pages/profile").then((m) => ({ default: m.ProfilePage })),
);
const SharePage = lazyAt(/^\/share\//, () =>
  import("./pages/share/[token]").then((m) => ({ default: m.SharePage })),
);
const SIGNED_IN = /^\/(home|chats|figures|profile)/;
const AppLayout = lazyAt(SIGNED_IN, () =>
  import("./layouts/app-layout").then((m) => ({ default: m.AppLayout })),
);
const PreferencesWrapper = lazyAt(SIGNED_IN, () =>
  import("./components/preferences-wrapper").then((m) => ({ default: m.PreferencesWrapper })),
);

declare global {
  interface Window {
    gtag: (command: string, targetId: string, config?: Record<string, unknown>) => void;
  }
}

class PageErrorBoundary extends React.Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-screen place-content-center justify-items-center gap-4 p-4 text-center">
        <p>This page did not load. Check your connection and reload.</p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </main>
    );
  }
}

function RouteTracker() {
  const location = useLocation();

  useEffect(() => {
    if (window.gtag) {
      window.gtag("config", "G-F2FVEHRW7E", {
        page_path: location.pathname + location.search,
      });
    }
  }, [location]);

  return null;
}

function ThemeInitializer() {
  const { user } = useUser();
  useTheme(user?.preferences);

  // Theme is initialized by the hook on mount
  return null;
}

function App() {
  const { userAuthenticated } = useAuth();

  // Initialize auth state once
  useInitAuth();

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ThemeInitializer />
        <RouteTracker />
        <Toaster position="top-right" />
        <PageErrorBoundary>
          <Suspense fallback={<Loader text="Loading..." />}>
            <Routes>
              <Route
                path="/"
                element={userAuthenticated ? <Navigate replace to="/home" /> : <LoginPage />}
              />
              <Route
                path="/signup"
                element={userAuthenticated ? <Navigate replace to="/home" /> : <SignupPage />}
              />
              <Route path="/share/:token" element={<SharePage />} />
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route element={<PreferencesWrapper />}>
                    <Route path="/home" element={<HomePage />} />
                    <Route path="/chats" element={<ChatsListPage />} />
                    <Route path="/chats/new/:slug" element={<NewConversationPage />} />
                    <Route path="/chats/:conversationId" element={<ConversationPage />} />
                    <Route path="/figures" element={<FiguresPage />} />
                    <Route path="/profile" element={<ProfilePage />} />
                  </Route>
                </Route>
              </Route>
            </Routes>
          </Suspense>
        </PageErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

const rootElement = document.getElementById("root");
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
