import { expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const user = { id: "new", email: "new@example.com", preferences: null };
const jesus = { id: 1, slug: "jesus", display_name: "Jesus Christ", is_active: true };
const chat = { id: "3f0c1b52-7c0e-4f6e-9a55-0d6b6a1c9e11", figure_id: 1, title: null };
const sent: string[] = [];

function answer(path: string, init?: RequestInit) {
  if (path === "/users/me") return Response.json({ data: user });
  if (path === "/figures") return Response.json({ data: [jesus] });
  if (path === "/figures/jesus") return Response.json({ data: jesus });
  if (path === "/conversations") {
    return Response.json({ data: init?.method === "POST" ? chat : [] });
  }
  if (path === "/chats/converse") {
    sent.push(init?.body as string);
    return new Response('data: {"type":"start"}\n\ndata: [DONE]\n\n', {
      headers: { "Content-Type": "text/event-stream" },
    });
  }
  throw new Error(`Unexpected request ${path}`);
}

const { Response: BunResponse } = globalThis;
GlobalRegistrator.register({ url: "https://app.test/home" });
globalThis.Response = BunResponse;
process.env.VITE_SUPABASE_URL = "https://db.test";
process.env.VITE_SUPABASE_ANON_KEY = "public";
process.env.VITE_API_URL = "https://api.test";
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
  answer(new URL(input instanceof Request ? input.url : input).pathname, init)) as typeof fetch;
localStorage.setItem(
  "sb-db-auth-token",
  JSON.stringify({
    access_token: "a.b.c",
    refresh_token: "r",
    token_type: "bearer",
    expires_at: Date.now() / 1000 + 3600,
    user,
  }),
);
document.body.innerHTML = '<div id="root"></div>';
// Needs the page that is set up above.
const { screen, fireEvent, waitFor } = await import("@testing-library/react");

test("a new account can write to Jesus at once, without questions first", async () => {
  await import("./main");

  await screen.findByRole("heading", { name: "What’s on your heart?" });
  // This link shows only after the app knows that the account has no preferences.
  await screen.findByRole("link", { name: "Choose how it speaks to you" });
  expect(screen.queryAllByRole("dialog").length).toBe(0);

  fireEvent.click(screen.getByRole("button", { name: "I feel alone." }));
  await waitFor(() => expect(sent.join()).toContain("I feel alone."));
  expect(screen.queryAllByRole("dialog").length).toBe(0);
  expect(location.pathname).toBe(`/chats/${chat.id}`);
});
