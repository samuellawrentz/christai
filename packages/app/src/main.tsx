import { Loader } from "@christianai/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import React, { lazy, Suspense, useEffect } from "react";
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

const SignupPage = lazy(() =>
  import("./pages/auth/signup").then((m) => ({ default: m.SignupPage })),
);
const ConversationPage = lazy(() =>
  import("./pages/chats/[id]").then((m) => ({ default: m.ConversationPage })),
);
const ChatsListPage = lazy(() =>
  import("./pages/chats/index").then((m) => ({ default: m.ChatsListPage })),
);
const NewConversationPage = lazy(() =>
  import("./pages/chats/new").then((m) => ({ default: m.NewConversationPage })),
);
const FiguresPage = lazy(() => import("./pages/figures").then((m) => ({ default: m.FiguresPage })));
const HomePage = lazy(() => import("./pages/home").then((m) => ({ default: m.HomePage })));
const ProfilePage = lazy(() => import("./pages/profile").then((m) => ({ default: m.ProfilePage })));
const SharePage = lazy(() =>
  import("./pages/share/[token]").then((m) => ({ default: m.SharePage })),
);
const AppLayout = lazy(() =>
  import("./layouts/app-layout").then((m) => ({ default: m.AppLayout })),
);
const PreferencesWrapper = lazy(() =>
  import("./components/preferences-wrapper").then((m) => ({ default: m.PreferencesWrapper })),
);

declare global {
  interface Window {
    gtag: (command: string, targetId: string, config?: Record<string, unknown>) => void;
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
