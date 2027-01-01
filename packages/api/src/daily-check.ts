import { ANSWER_SETTINGS } from "./controllers/chats";
import { askModel } from "./libs/model";

const API = "https://api.talktojesustoday.com";
const APP = "https://app.talktojesustoday.com";

async function checkPreflight(path: string) {
  const res = await fetch(API + path, {
    method: "OPTIONS",
    headers: {
      Origin: APP,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,user-agent",
    },
    signal: AbortSignal.timeout(20_000),
  });
  const headers = res.headers.get("access-control-allow-headers")?.toLowerCase() ?? "";
  if (
    !res.ok ||
    res.headers.get("access-control-allow-origin") !== APP ||
    !headers.split(/,\s*/).includes("user-agent")
  ) {
    throw new Error(`Safari cannot send messages (preflight answered ${res.status})`);
  }
}

async function checkAnswer() {
  const res = await askModel(
    {
      ...ANSWER_SETTINGS,
      messages: [{ role: "user", content: "In one short sentence: who was Moses?" }],
    },
    AbortSignal.timeout(60_000),
  );
  const answer = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  if (!answer.choices?.[0]?.message?.content?.trim()) throw new Error("The model sent no words");
}

/** Returns one line for each thing that does not work. */
export async function findProblems(): Promise<string[]> {
  const checks = {
    "/public/chat": checkPreflight("/public/chat"),
    "/chats/converse": checkPreflight("/chats/converse"),
    "AI answer": checkAnswer(),
  };
  const results = await Promise.allSettled(Object.values(checks));
  return Object.keys(checks).flatMap((name, i) => {
    const result = results[i];
    return result?.status === "rejected" ? `${name}: ${result.reason?.message}` : [];
  });
}
