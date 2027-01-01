import { expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const user = { id: "new", email: "new@example.com", preferences: null };
const jesus = { id: 1, slug: "jesus", display_name: "Jesus Christ", is_active: true };
const chat = {
  id: "3f0c1b52-7c0e-4f6e-9a55-0d6b6a1c9e11",
  figure_id: 1,
  title: null,
  figures: jesus,
};
const old = {
  id: "old",
  figure_id: 1,
  title: "Old chat",
  figures: jesus,
  updated_at: "2026-12-31",
};
const chats = [old];
const sent: string[] = [];
let messagesFail = false;

function answer(path: string, init?: RequestInit) {
  if (path === "/users/me") return Response.json({ data: user });
  if (path === "/figures") return Response.json({ data: [jesus] });
  if (path === "/figures/jesus") return Response.json({ data: jesus });
  if (path === "/conversations") {
    return Response.json({ data: init?.method === "POST" ? chat : chats });
  }
  if (path.endsWith("/messages")) {
    return messagesFail
      ? Response.json({ message: "gone" }, { status: 404 })
      : Response.json({ data: [] });
  }
  if (path === "/conversations/old") return Response.json({ data: old });
  if (path === `/conversations/${chat.id}`) return Response.json({ data: chat });
  if (path === "/chats/converse") {
    sent.push(init?.body as string);
    chats.unshift({ ...chat, title: "", updated_at: "2027-01-01" });
    return new Response(
      [
        { type: "start" },
        { type: "text-start", id: "t" },
        { type: "text-delta", id: "t", delta: "I am with you." },
        { type: "text-end", id: "t" },
        { type: "finish" },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join(""),
      {
        headers: { "Content-Type": "text/event-stream" },
      },
    );
  }
  throw new Error(`Unexpected request ${path}`);
}

// The page's own fetch and streams do not work together in this fake browser.
const { Response, ReadableStream, TransformStream, TextDecoderStream } = globalThis;
GlobalRegistrator.register({ url: "https://app.test/home" });
Object.assign(globalThis, { Response, ReadableStream, TransformStream, TextDecoderStream });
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

const { queryClient } = await import("./lib/query-client");

test("a new account can write to Jesus at once, without questions first", async () => {
  await import("./main");

  await screen.findByRole("heading", { name: "What’s on your heart?" });
  // This link shows only after the app knows that the account has no preferences.
  await screen.findByRole("link", { name: "Choose how it speaks to you" });
  expect(screen.queryAllByRole("dialog").length).toBe(0);

  fireEvent.click(screen.getByRole("button", { name: "I feel alone." }));
  await waitFor(() => expect(sent.join()).toContain("I feel alone."));
  await screen.findByText("I am with you.");
  expect(screen.queryAllByRole("dialog").length).toBe(0);
  expect(location.pathname).toBe(`/chats/${chat.id}`);
});

test("an answer stays on the page when loading the chat again fails", async () => {
  messagesFail = true;
  await queryClient.invalidateQueries({ queryKey: ["conversations", chat.id] });
  screen.getByText("I am with you.");
});

test("coming back to a chat does not send its first message again", async () => {
  messagesFail = false;
  fireEvent.click(screen.getAllByRole("link", { name: /Old chat/ })[0]!);
  await screen.findByRole("heading", { name: /Old chat/ });
  fireEvent.click(screen.getAllByRole("link", { name: /Talk with Jesus/ })[0]!);
  await screen.findByText("I am with you.");
  expect(sent).toHaveLength(1);
});
