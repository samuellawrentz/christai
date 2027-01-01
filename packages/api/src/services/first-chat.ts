import type { PersonSlug } from "@christianai/shared/constants/people";

/**
 * A chat before sign-in. It is not in our database: the visitor's browser keeps it as `chat`, with
 * our signature as `proof`, so nobody can send us answers that we did not write. A new key ends the
 * chats that still wait in a browser.
 */
export type FirstChat = {
  slug: PersonSlug;
  messages: { role: "user" | "assistant"; content: string }[];
};

const bytes = (text: string) => new TextEncoder().encode(text);
const signingKey = () => {
  const secret = process.env.PUBLIC_OPENROUTER_API_KEY;
  if (!secret) throw new Error("PUBLIC_OPENROUTER_API_KEY is not set");
  return crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
};

export async function sign(text: string) {
  const signature = await crypto.subtle.sign("HMAC", await signingKey(), bytes(text));
  return Buffer.from(signature).toString("hex");
}

export async function pack(firstChat: FirstChat) {
  const chat = JSON.stringify(firstChat);
  return { chat, proof: await sign(`chat ${chat}`) };
}

export async function unpack(chat: string, proof: string): Promise<FirstChat | null> {
  const ours = await crypto.subtle.verify(
    "HMAC",
    await signingKey(),
    Buffer.from(proof, "hex"),
    bytes(`chat ${chat}`),
  );
  return ours ? JSON.parse(chat) : null;
}
