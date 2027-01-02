import { expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { User } from "@supabase/supabase-js";

const user = {
  ...{ id: "new", email: "new@example.com", preferences: null as object | null },
  about_note: null as string | null,
};
let newNote: string | undefined;
let noteAsked = 0;
let noteFails = false;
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
const firstChats: string[] = [];
let firstChatStatus = 200;
let refusal = "";
/** What the app told our API about messages without an answer. */
let told: string[] = [];
let cookies: string | undefined;
let saved: object[] = [];
let savedOld: object[] = [];
let messagesFail = false;
let preferencesFail = 0;
let messagesWait: Promise<void> | undefined;
let modelSends: (...events: object[]) => void;
let connectionEnds: () => void;
let connectionBreaks: () => void;
const words = (delta: string) => ({ type: "text-delta", id: "t", delta });

async function answer(path: string, init?: RequestInit) {
  if (path.endsWith(".m4a")) {
    if (musicFails) throw new TypeError("network");
    return new Response("music");
  }
  if (path === "/auth/v1/logout") return new Response(null, { status: 204 });
  if (path === "/users/me" && init?.method === "PATCH") {
    if (preferencesFail-- > 0) return Response.json({ message: "down" }, { status: 500 });
    // Like the database: what comes in takes the place of all that was there.
    Object.assign(user, JSON.parse(init.body as string));
  }
  if (path === "/users/me") return Response.json({ data: user });
  if (path === "/users/me/note") {
    noteAsked++;
    if (noteFails) return Response.json({ message: "down" }, { status: 500 });
    if (newNote) user.about_note = newNote;
    return Response.json({ data: { changed: !!newNote } });
  }
  if (path === "/figures") return Response.json({ data: [jesus] });
  if (path === "/figures/jesus") return Response.json({ data: jesus });
  if (path === "/conversations/first") {
    firstChats.push(init?.body as string);
    const { proof } = JSON.parse(init?.body as string);
    const id = proof === "ab" ? chat.id : `saved ${proof}`;
    return Response.json({ data: { id } }, { status: firstChatStatus });
  }
  if (path === "/conversations" && init?.method === "POST") {
    chats.unshift({ ...chat, title: "", updated_at: "2027-01-01" });
    return Response.json({ data: chat });
  }
  if (path === "/conversations") return Response.json({ data: chats });
  if (path.endsWith("/messages")) {
    await messagesWait;
    return messagesFail
      ? Response.json({ message: "gone" }, { status: 404 })
      : Response.json({ data: path.includes(chat.id) ? saved : savedOld });
  }
  if (path === "/conversations/old" && init?.method === "DELETE") {
    user.about_note = null;
    return Response.json({ data: old });
  }
  if (path === "/conversations/old") return Response.json({ data: old });
  if (path === `/conversations/${chat.id}`) return Response.json({ data: chat });
  if (/chat$|converse$/.test(path) && refusal === "blocked") throw new TypeError("Load failed");
  if (path === "/public/chat" && refusal) return new Response(refusal, { status: 429 });
  if (path === "/chats/converse" || path === "/public/chat") {
    sent.push(init?.body as string);
    cookies = init?.credentials;
    return new Response(
      new ReadableStream({
        start(stream) {
          modelSends = (...events) => {
            for (const event of events) {
              stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
            }
          };
          connectionEnds = () => stream.close();
          connectionBreaks = () => stream.error(new TypeError("network"));
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } },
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
const signIn = () =>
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
signIn();
document.body.innerHTML = '<div id="root"></div>';
navigator.sendBeacon = (url, text) => {
  expect(url).toBe("https://api.test/no-answer");
  return told.push(text as string) > 0;
};
let music = "never started";
let musicFails = true;
const part = { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect: () => part };
globalThis.AudioContext = class {
  decodeAudioData = async () => ({});
  createBufferSource = () => ({
    ...part,
    start() {
      music = "playing";
    },
  });
  createGain = () => part;
  resume = async () => {
    if (music === "paused") music = "playing";
  };
  suspend = async () => {
    music = "paused";
  };
  close = async () => {
    music = "stopped";
  };
} as unknown as typeof AudioContext;
// Needs the page that is set up above.
const { screen, fireEvent, waitFor } = await import("@testing-library/react");

const { queryClient } = await import("./lib/query-client");
const { useAuthStore } = await import("./shared/hooks/use-auth");

test("a new account can write to Jesus at once, without questions first", async () => {
  await import("./main");

  await screen.findByRole("heading", { name: "What’s on your heart?" });
  await waitFor(() => expect(queryClient.getQueryData<User>(["user", "me"])?.id).toBe("new"));
  expect(screen.queryByText(/speaks? to you/)).toBeNull();
  expect(screen.queryAllByRole("dialog").length).toBe(0);

  fireEvent.click(screen.getByRole("button", { name: "I feel alone." }));
  await waitFor(() => expect(sent.join()).toContain("I feel alone."));
  modelSends({ type: "start" }, { type: "text-start", id: "t" }, words("I am"));
  await screen.findByText("I am");
  expect(screen.queryAllByRole("dialog").length).toBe(0);
  expect(location.pathname).toBe(`/chats/${chat.id}`);
});

test("an answer goes on while another chat is open", async () => {
  fireEvent.click(screen.getAllByRole("link", { name: /Old chat/ })[0]!);
  await screen.findByRole("heading", { name: /Old chat/ });
  modelSends(words(" with"));
  fireEvent.click(screen.getAllByRole("link", { name: /Talk with Jesus/ })[0]!);
  await screen.findByText("I am with");
  expect(screen.queryAllByRole("alert").length).toBe(0);

  modelSends(
    words(" you."),
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: "stop" },
  );
  connectionEnds();
  await screen.findByText("I am with you.");
  expect(sent).toHaveLength(1);
});

test("an answer stays on the page when loading the chat again fails", async () => {
  messagesFail = true;
  await queryClient.invalidateQueries({ queryKey: ["conversations", chat.id] });
  screen.getByText("I am with you.");
});

const write = async (text: string) => {
  const before = sent.length;
  fireEvent.change(screen.getByLabelText(/^Write to Jesus/), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(sent).toHaveLength(before + 1));
};
const cutOff = async (text: string) => {
  modelSends({ type: "start" }, { type: "text-start", id: "t" }, words(text));
  await screen.findByText(text);
  connectionBreaks();
  await screen.findByText(/The answer was cut off/);
};
const save = (...rows: string[]) => {
  saved = rows.map((row) => {
    const [role, content] = row.split(": ");
    return { id: row, role, content };
  });
};
/** A report comes half a second after the message: first let those of earlier tests come. */
const onlyNewReports = async () => {
  await Bun.sleep(510);
  told = [];
};
const askAgain = () => fireEvent.click(screen.getByRole("button", { name: "Ask again" }));

test("Ask again shows a saved answer that did not arrive, and does not ask twice", async () => {
  await write("Why?");
  await cutOff("Because");

  askAgain();
  await screen.findByText("No connection. Please try again.");
  screen.getByText("Because");
  expect(sent).toHaveLength(2);

  messagesFail = false;
  save("user: I feel alone.", "assistant: I am with you.", "user: Why?", "assistant: I love you.");
  askAgain();
  await screen.findByText("I love you.");
  expect(screen.queryAllByRole("alert").length).toBe(0);
  expect(sent).toHaveLength(2);
});

test("it also finds the saved answer after the same question failed to send before", async () => {
  messagesFail = true;
  await write("Where?");
  connectionBreaks();
  await screen.findByText(/No answer came back/);
  await write("Where?");
  await cutOff("Near");
  // One is from the test before.
  await waitFor(() => expect(told).toEqual(["member 200", "member 200", "member 200"]));

  messagesFail = false;
  save("user: Why?", "assistant: I love you.", "user: Where?", "assistant: Near you.");
  askAgain();
  await screen.findByText("Near you.");
  expect(screen.queryAllByRole("alert").length).toBe(0);
  expect(screen.getAllByText("Where?")).toHaveLength(1);
  expect(sent).toHaveLength(4);
});

test("Ask again sends the question again when no answer was saved", async () => {
  save("user: Where?", "assistant: Near you.", "user: When?");
  await write("When?");
  await cutOff("No");

  askAgain();
  await waitFor(() => expect(sent).toHaveLength(6));
  modelSends({ type: "start" }, { type: "text-start", id: "t" }, words("Now."), {
    type: "finish",
    finishReason: "stop",
  });
  connectionEnds();
  await screen.findByText("Now.");
  await waitFor(() => expect(screen.queryAllByRole("alert").length).toBe(0));
  expect(screen.getAllByText("When?")).toHaveLength(1);
});

test("Ask again does nothing when the user wrote something new in the meantime", async () => {
  await write("Who?");
  await cutOff("He");
  let go = () => {};
  messagesWait = new Promise((resolve) => {
    go = resolve;
  });
  askAgain();
  await write("How?");
  go();
  await messagesWait;
  modelSends({ type: "start" }, { type: "text-start", id: "t" }, words("So."), {
    type: "finish",
    finishReason: "stop",
  });
  connectionEnds();
  await screen.findByText("So.");
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  expect(sent).toHaveLength(8);
});

test("the app tells the API when an answer ends early or the browser blocks the message", async () => {
  await onlyNewReports();
  save("user: How?", "assistant: So.");
  await write("Where to?");
  modelSends({ type: "start" }, { type: "text-start", id: "t" }, words("Up"));
  await screen.findByText("Up");
  connectionEnds();
  await waitFor(() => expect(told).toEqual(["member 200"]));

  refusal = "blocked";
  fireEvent.change(screen.getByLabelText(/^Write to Jesus/), { target: { value: "Still?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(told).toEqual(["member 200", "member 0"]));
  refusal = "";
});

test("the music plays until the user turns it off, and the app remembers that", async () => {
  const showTab = (visible: boolean) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: !visible });
    fireEvent(document, new Event("visibilitychange"));
  };
  expect(music).toBe("stopped"); // The file did not load until now.
  musicFails = false;
  showTab(false);
  fireEvent.click(document.body);
  await Bun.sleep(5); // Time enough to load, if it tried.
  showTab(true);
  expect(music).toBe("stopped");
  fireEvent.click(document.body);
  await waitFor(() => expect(music).toBe("playing"));
  showTab(false);
  expect(music).toBe("paused");
  showTab(true);
  expect(music).toBe("playing");

  fireEvent.click(screen.getAllByRole("button", { name: "Turn music off" })[0] as HTMLElement);
  expect(music).toBe("stopped");
  fireEvent.click(document.body);
  expect(music).toBe("stopped");
  // What the next visit reads.
  const reloaded: typeof import("./hooks/use-music") = await import(
    `./hooks/use-music?${Date.now()}`
  );
  expect(reloaded.useMusic.getState().on).toBe(false);

  fireEvent.click(screen.getAllByRole("button", { name: "Turn music on" })[0] as HTMLElement);
  fireEvent.click(document.body);
  await waitFor(() => expect(music).toBe("playing"));
});

const QUESTION = "How should I speak to you?";
const answeredTimes = (times: number) => {
  savedOld = Array.from({ length: times }, (_, i) => [
    { id: `q${i}`, role: "user", content: `Question ${i}` },
    { id: `a${i}`, role: "assistant", content: `Answer ${i}` },
  ]).flat();
  return queryClient.invalidateQueries({ queryKey: ["conversations", "old"] });
};

test("after the third answer one tap sets the tone, and keeps the other choices", async () => {
  localStorage.removeItem("asked-tone:new");
  user.preferences = { theme: "dark" };
  await queryClient.invalidateQueries({ queryKey: ["user", "me"] });
  await answeredTimes(2);
  visit("/chats/old");
  await screen.findByText("Answer 1");
  expect(screen.queryByText(QUESTION)).toBeNull();

  await answeredTimes(3);
  await screen.findByText(QUESTION);
  preferencesFail = 1;
  fireEvent.click(screen.getByRole("button", { name: "Warm" }));
  await screen.findByText(/Saving for all your chats/);
  await screen.findByText(QUESTION);
  fireEvent.click(screen.getByRole("button", { name: "Warm" }));
  await screen.findByText(/Saved for all your chats/);
  await waitFor(() => expect(user.preferences).toEqual({ theme: "dark", tone: "warm" }));
});

test("each account is asked only once, also when another account comes in between", async () => {
  const openAs = async (id: string) => {
    visit("/figures");
    await waitFor(() => expect(screen.queryByText("Answer 2")).toBeNull());
    Object.assign(user, { id, preferences: null });
    await queryClient.invalidateQueries({ queryKey: ["user", "me"] });
    visit("/chats/old");
    await screen.findByText("Answer 2");
  };
  localStorage.removeItem("asked-tone:new");
  await openAs("new");
  await screen.findByText(QUESTION);
  await openAs("other");
  await screen.findByText(QUESTION);
  fireEvent.click(screen.getByRole("button", { name: "Close the question" }));
  expect(screen.queryByText(QUESTION)).toBeNull();
  await openAs("new");
  expect(screen.queryByText(QUESTION)).toBeNull();
});

const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const isOn = (name: string) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true";

test("on the preferences page each tap saves, and a second tap takes it back", async () => {
  visit("/profile");
  await screen.findByRole("heading", { name: "Preferences" });
  tap("Formal");
  tap("Teenager (relatable examples)");
  await waitFor(() => expect(user.preferences).toEqual({ tone: "formal", age_group: "teen" }));

  await waitFor(() => expect(isOn("Formal")).toBe(true));
  tap("Formal");
  await waitFor(() => expect(user.preferences).toEqual({ age_group: "teen" }));
});

test("a choice that was not saved goes back, and does not touch the next one", async () => {
  preferencesFail = 1;
  tap("Warm");
  tap("Everyday");
  await screen.findByText("Your choice was not saved. Try again.");
  await waitFor(() =>
    expect(user.preferences).toEqual({ age_group: "teen", tone: "conversational" }),
  );

  preferencesFail = 2;
  tap("Warm");
  tap("Formal");
  await waitFor(() => expect(preferencesFail).toBe(0));
  await waitFor(() => expect(isOn("Everyday")).toBe(true));
  expect(isOn("Warm") || isOn("Formal")).toBe(false);
});

test("a choice made on another device stays", async () => {
  user.preferences = { age_group: "senior" };
  tap("Warm");
  await waitFor(() => expect(user.preferences).toEqual({ age_group: "senior", tone: "warm" }));
});

test("the age Child is not offered, but where it is saved it stays until another is chosen", async () => {
  user.preferences = { age_group: "child", tone: "warm" };
  await queryClient.invalidateQueries({ queryKey: ["user", "me"] });
  await screen.findByText(/You chose the age "Child" before/);
  expect(screen.queryByRole("button", { name: /Child/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /memory/ })).toBeNull();
  tap("Formal");
  await waitFor(() => expect(user.preferences).toEqual({ age_group: "child", tone: "formal" }));

  tap("Senior (thoughtful approach)");
  await screen.findByRole("button", { name: "Turn memory off" });
  tap("Warm");
  await waitFor(() => expect(user.preferences).toEqual({ age_group: "senior", tone: "warm" }));
});

test("the note comes in the background, and can be deleted and switched off", async () => {
  await screen.findByText(/Nothing yet/);
  newNote = "You have a sister, Lena.";
  await queryClient.invalidateQueries({ queryKey: ["refresh-note"] });
  await screen.findByText(newNote);

  tap("Delete the note");
  await waitFor(() => expect(user.about_note).toBeNull());
  expect(screen.queryByText(newNote)).toBeNull();
  expect(user.preferences).toEqual({ age_group: "senior", tone: "warm" });

  tap("Turn memory off");
  await waitFor(() => expect(user.preferences).toMatchObject({ memory: "off" }));
  await screen.findByText(/Memory is off/);
  tap("Turn memory on");
  await waitFor(() => expect(user.preferences).toMatchObject({ memory: "on" }));
});

test("when a chat is deleted, its note goes and a new one is asked for", async () => {
  await queryClient.invalidateQueries({ queryKey: ["refresh-note"] });
  await screen.findByText(newNote!);
  noteFails = true;
  noteAsked = 0;
  visit("/chats");
  const menus = await screen.findAllByRole("button", { name: "More options" });
  fireEvent.keyDown(menus.at(-1)!, { key: "Enter" }); // The oldest chat is the last one.
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await waitFor(() => expect(noteAsked).toBe(1));

  visit("/profile");
  await screen.findByText(/Nothing yet/);
  window.dispatchEvent(new Event("visibilitychange"));
  await new Promise((done) => setTimeout(done, 50));
  expect(noteAsked).toBe(1); // It failed, but that counts too.
  expect(queryClient.getQueryState(["refresh-note", user.id])?.status).toBe("success");
  expect(queryClient.isFetching({ queryKey: ["refresh-note"] })).toBe(0);
  newNote = undefined;
  noteFails = false;
});

test("the switch in the menu and the preferences page agree on light and dark", async () => {
  const isDark = () => document.documentElement.classList.contains("dark");
  tap("Light");
  await waitFor(() => expect(user.preferences).toMatchObject({ theme: "light" }));
  await waitFor(() => expect(isDark()).toBe(false));

  visit("/figures");
  fireEvent.click(await screen.findByRole("button", { name: "Dark colours" }));
  await waitFor(() => expect(user.preferences).toMatchObject({ theme: "dark" }));
  visit("/profile");
  await screen.findByRole("heading", { name: "Preferences" });
  expect(isDark()).toBe(true);
  expect(isOn("Dark")).toBe(true);

  preferencesFail = 1;
  tap("Light");
  await screen.findByText("Light or dark was not saved to your account. Try again.");
  await waitFor(() => expect(isDark()).toBe(true));
});

test("sign-out clears the chats from memory", async () => {
  expect(queryClient.getQueriesData({ queryKey: ["conversations", chat.id] })).not.toBeEmpty();
  await useAuthStore.getState().signOut();
  expect(queryClient.getQueriesData({ queryKey: ["conversations", chat.id] })).toBeEmpty();
});

const visit = (path: string) => {
  history.pushState(null, "", path);
  fireEvent(window, new PopStateEvent("popstate"));
};

test("an unknown address leads to the sign-in page, and to the chat when signed in", async () => {
  const user = { id: "new" } as User;
  visit("/login");
  await screen.findByRole("button", { name: "Continue with Google" });
  expect(location.pathname).toBe("/");

  useAuthStore.setState({ user });
  await waitFor(() => expect(location.pathname).toBe("/home"));
  visit("/some/old/address");
  await waitFor(() => expect(location.pathname).toBe("/home"));
  await screen.findByRole("heading", { name: "What’s on your heart?" });
});

test("a line picked on the landing page waits in the field after sign-in", async () => {
  useAuthStore.setState({ user: null });
  await screen.findByRole("button", { name: "Continue with Google" });
  history.pushState(null, "", `/chats/new/jesus#say=${encodeURIComponent("I feel alone.")}`);
  fireEvent(window, new PopStateEvent("popstate"));
  await waitFor(() => expect(location.pathname).toBe("/"));

  useAuthStore.setState({ user: { id: "new" } as User });
  const field = await screen.findByRole("textbox", { name: "Write to Jesus" });
  expect((field as HTMLTextAreaElement).value).toBe("I feel alone.");
});

const waitingChat = (proof: string, draft: string) => ({ before: { chat: "{}", proof }, draft });
const signInAfterWriting = async (status: number, start = "/chats/new/jesus", others = {}) => {
  useAuthStore.setState({ user: null });
  await screen.findByRole("button", { name: "Continue with Google" });
  sessionStorage.setItem("start-at", start);
  sessionStorage.setItem(
    "first-chats",
    JSON.stringify({ jesus: waitingChat("ab", "And tomorrow?"), ...others }),
  );
  firstChatStatus = status;
  signIn();
  useAuthStore.setState({ user: { id: "new" } as User });
};
const waiting = () => JSON.parse(sessionStorage.getItem("first-chats") ?? "{}");
const draftShown = (text: string) =>
  waitFor(() => expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe(text));

test("what a visitor wrote is saved after sign-in, and the unsent text waits in that chat", async () => {
  const before = firstChats.length;
  await signInAfterWriting(200);
  await waitFor(() => expect(location.pathname).toBe(`/chats/${chat.id}`));
  await draftShown("And tomorrow?");
  expect(firstChats.slice(before)).toEqual(['{"chat":"{}","proof":"ab"}']);
  expect(waiting().jesus).toEqual({});

  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(sent.at(-1)).toContain("And tomorrow?"));
  expect(JSON.stringify(waiting())).not.toContain("tomorrow");
});

test("two chats are both saved, and each keeps its own unsent text", async () => {
  await signInAfterWriting(200, "/home", { moses: waitingChat("cd", "Were you afraid?") });
  await waitFor(() => expect(location.pathname).toBe(`/chats/${chat.id}`));
  await draftShown("And tomorrow?");
  expect(waiting()["saved cd"].draft).toBe("Were you afraid?");
});

test("the copy stays when saving fails, also after a new message", async () => {
  await signInAfterWriting(500);
  await screen.findByText(/Reload the page to try again/);
  await draftShown("And tomorrow?");
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(location.pathname).toBe(`/chats/${chat.id}`));
  expect(waiting().jesus).toEqual({ before: { chat: "{}", proof: "ab" } });
});

test("the copy goes when the server never takes it, and the unsent text stays", async () => {
  await signInAfterWriting(400);
  await screen.findByText("Your first messages could not be saved.");
  await draftShown("And tomorrow?");
  expect(waiting().jesus).toEqual({ draft: "And tomorrow?" });
});

test("sign-out also forgets what was written before sign-in", async () => {
  expect(sessionStorage.getItem("first-chats")).toContain("tomorrow");
  useAuthStore.setState({ user: null });
  await waitFor(() => expect(sessionStorage.getItem("first-chats")).toBeNull());
});

test("a cancelled Google sign-in says so, once", async () => {
  const { render, cleanup } = await import("@testing-library/react");
  const { LoginPage } = await import("./pages/auth/login");
  for (const address of ["/?error=access_denied", "/#error=access_denied&error_code=1"]) {
    history.pushState(null, "", address);
    render(<LoginPage />);
    expect(screen.getByRole("alert").textContent).toContain("You are not signed in yet");
    expect(location.href).toBe("https://app.test/");
    cleanup();
  }
});

test("inside another app the address keeps the picked line, after the sign-in is read", async () => {
  const { act } = await import("@testing-library/react");
  useAuthStore.setState({ user: null });
  await screen.findByRole("button", { name: "Continue with Google" });
  const real = navigator.userAgent;
  const pretend = (value: string) =>
    Object.defineProperty(navigator, "userAgent", { configurable: true, value });
  pretend("iPhone Instagram 350.0");
  sessionStorage.setItem("start-at", "/chats/new/jesus#say=x");
  history.replaceState(history.state, "", "/?code=abc");
  act(() => useAuthStore.setState({ loading: true }));
  expect(location.search).toBe("?code=abc");
  act(() => useAuthStore.setState({ loading: false }));
  expect(location.pathname + location.hash).toBe("/chats/new/jesus#say=x");
  pretend(real);
});

test("only the browsers inside other apps get the hint about Google", async () => {
  const { refusedByGoogle } = await import("./pages/auth/login");
  const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
  const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9";
  expect(refusedByGoogle(`${iPhone} Mobile/15E148 Instagram 350.0`)).toBe(true);
  expect(refusedByGoogle(`${iPhone} Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]`)).toBe(true);
  expect(refusedByGoogle(`${android}; wv) Chrome/140.0 Mobile Safari/537.36`)).toBe(true);
  expect(refusedByGoogle(`${iPhone} Version/18.0 Mobile/15E148 Safari/604.1`)).toBe(false);
  expect(refusedByGoogle(`${android}) Chrome/140.0 Mobile Safari/537.36`)).toBe(false);
});

let checks = 0;
let checkRemoved = false;
let box: Record<string, (token?: string) => void> = {};
/** With `ignored` the check wants a click, and nobody clicks. */
const openAsVisitor = async (waiting = {}, ignored = false) => {
  checks = 0;
  checkRemoved = false;
  const check = () =>
    queueMicrotask(() => {
      checks++;
      if (ignored) box["before-interactive-callback"]?.();
      else box.callback?.(`token ${checks}`);
    });
  window.turnstile = {
    render(_box, options) {
      box = options as typeof box;
      check();
      return "widget";
    },
    reset: check,
    remove() {
      checkRemoved = true;
    },
  };
  process.env.VITE_TURNSTILE_SITE_KEY = "site";
  refusal = "";
  useAuthStore.setState({ user: null });
  visit("/");
  await screen.findByRole("button", { name: "Continue with Google" });
  sessionStorage.setItem("first-chats", JSON.stringify(waiting));
  visit(`/chats/new/jesus#say=${encodeURIComponent("I feel alone.")}`);
  await screen.findByRole("link", { name: "Sign in" });
};
const signed = (messages: number) => ({
  chat: JSON.stringify({
    slug: "jesus",
    messages: Array.from({ length: messages }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      content: `line ${i}`,
    })),
  }),
  proof: `proof ${messages}`,
});
const answerVisitor = async (text: string, messages: number) => {
  modelSends(
    { type: "start" },
    { type: "text-start", id: "t" },
    words(text),
    { type: "text-end", id: "t" },
    { type: "finish", messageMetadata: signed(messages) },
  );
  connectionEnds();
  await screen.findByText(text);
  await waitFor(() => expect(sessionStorage.getItem("first-chats")).toContain(`proof ${messages}`));
};

test("a visitor gets two answers, then signs in to go on", async () => {
  await openAsVisitor();
  await write("I am tired.");
  expect(JSON.parse(sent.at(-1)!)).toEqual({
    slug: "jesus",
    message: "I am tired.",
    token: "token 1",
  });
  expect(cookies).toBe("include");
  expect(screen.getByRole<HTMLTextAreaElement>("textbox").readOnly).toBe(true);
  expect(checks).toBe(1);
  await answerVisitor("Come to me.", 2);
  await waitFor(() => expect(checks).toBe(2));

  await write("And tomorrow?");
  expect(JSON.parse(sent.at(-1)!)).toMatchObject({ before: signed(2), token: "token 2" });
  expect(screen.queryByText(/Sign in to keep talking/)).toBeNull();
  await answerVisitor("Do not worry.", 4);

  await screen.findByText("Sign in to keep talking. Your messages come with you.");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(checks).toBe(2);
  expect(checkRemoved).toBe(true);
  expect(JSON.parse(sessionStorage.getItem("first-chats")!)).toEqual({
    jesus: { before: signed(4) },
  });
});

test("a visitor who must click the check first is told so, and then the message goes out once", async () => {
  await openAsVisitor({}, true);
  const before = sent.length;
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "I am tired." } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("Please tick the box below, then your message is sent.");
  expect(sent).toHaveLength(before);

  box["after-interactive-callback"]?.();
  box.callback?.("clicked");
  await screen.findByText("Jesus is answering");
  await waitFor(() => expect(sent).toHaveLength(before + 1));
  expect(JSON.parse(sent.at(-1)!)).toMatchObject({ message: "I am tired.", token: "clicked" });
  await answerVisitor("Come to me.", 2);
  expect(sent).toHaveLength(before + 1);
});

test("a visitor with no free answers left is not checked again", async () => {
  await openAsVisitor({ jesus: { before: signed(4) } });
  await screen.findByText("Sign in to keep talking. Your messages come with you.");
  await Bun.sleep(5);
  expect(checks).toBe(0);
});

test("a message that gets no answer goes back to the field, and waits there after sign-in", async () => {
  await onlyNewReports();
  await openAsVisitor();
  await write("Are you there?");
  connectionBreaks();
  await screen.findByText("No answer came back. Send it again. (Code 200)");
  await draftShown("Are you there?");

  refusal = "blocked";
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("No answer came back. Send it again. (Code 0)");

  refusal = "day";
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText(/Today’s free messages are used up/);
  await waitFor(() => expect(told).toEqual(["visitor 200", "visitor 0"]));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Are you here?" } });

  signIn();
  useAuthStore.setState({ user: { id: "new" } as User });
  await screen.findByRole("link", { name: /Old chat/ });
  await draftShown("Are you here?");
});

test("a visitor who reloads sees the answered messages again", async () => {
  await openAsVisitor({ jesus: { before: signed(2) } });
  await screen.findByText("line 1");
  await draftShown("");
});

test("sign-out does not show the page of a visitor with the old text", async () => {
  await openAsVisitor({ jesus: { draft: "My secret" } });
  useAuthStore.setState({ user: { id: "new" } as User });
  await screen.findByRole("link", { name: /Old chat/ });
  useAuthStore.setState({ user: null });
  await screen.findByRole("heading", { name: "Talk to Jesus" });
  expect(location.pathname).toBe("/");
});

test("a visitor's own text stays in the field when they pick a line", async () => {
  await openAsVisitor();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Can I still be forgiven?" } });
  const before = sent.length;
  fireEvent.click(screen.getByRole("button", { name: "I’m worn out." }));
  await waitFor(() => expect(sent).toHaveLength(before + 1));
  await answerVisitor("Rest.", 2);
  await draftShown("Can I still be forgiven?");
  expect(waiting().jesus.draft).toBe("Can I still be forgiven?");
});

test("an answer that the visitor left does not replace what they write after it", async () => {
  await openAsVisitor();
  await write("Are you there?");
  modelSends({ type: "start" }, { type: "text-start", id: "t" }, words("I am"));
  await screen.findByText("I am");
  fireEvent.click(screen.getByRole("link", { name: "Sign in" }));
  await screen.findByRole("heading", { name: "Talk to Jesus" });

  visit("/chats/new/jesus");
  await draftShown("Are you there?");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Something new" } });
  modelSends({ type: "finish", messageMetadata: signed(2) });
  connectionEnds();
  await Bun.sleep(20);
  expect(waiting().jesus).toEqual({ draft: "Something new" });
});
