/** Everyone a visitor can write to before sign-in: the name for each address `/chats/new/<slug>`. */
export const PEOPLE = {
  jesus: "Jesus",
  moses: "Moses",
  david: "David",
  paul: "Paul",
  mary: "Mary",
  abraham: "Abraham",
  peter: "Peter",
  solomon: "Solomon",
  joshua: "Joshua",
  elijah: "Elijah",
  deborah: "Deborah",
  ruth: "Ruth",
  esther: "Esther",
  "john-the-baptist": "John the Baptist",
} as const;

export type PersonSlug = keyof typeof PEOPLE;

export const isPerson = (slug: string | undefined): slug is PersonSlug =>
  !!slug && Object.hasOwn(PEOPLE, slug);
