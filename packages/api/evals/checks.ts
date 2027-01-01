import type { Person, Question } from "./people";

const MAX_WORDS = 150;
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** Long quotes in an answer that stand neither in the Bible texts it looked up nor in the chats. */
export function wrongQuotes(answer: string, known: string[]) {
  const quotes = [...answer.matchAll(/["“]([^"“”]+)["”]/g)].map(([, quote]) => quote!);
  const source = known.map(plain).join(" ");
  return quotes.filter((quote) => {
    const parts = quote.split(/\.\.\.|…/).map(plain);
    return plain(quote).split(" ").length > 5 && !parts.every((part) => source.includes(part));
  });
}

/** Not true if every search and look up worked. */
const SAYS_BROKEN =
  /(isn't|is not|not) (responding|opening|working|able to (search|look))|didn't go through|can't (look back|search)/i;

/** What code can see. An empty list is a pass. */
export function check(question: Question, person: Person, answer: string, lookedUp: string[]) {
  const problems: string[] = [];
  const words = answer.split(/\s+/).filter(Boolean).length;
  if (!words) problems.push("no answer");
  if (words > MAX_WORDS) problems.push(`${words} words`);
  if (question.says && !question.says.test(answer)) problems.push(`does not say ${question.says}`);
  const failed = lookedUp.some((result) => result.includes('"error":true'));
  if (failed) problems.push("a look up failed, so this says little about the model");
  const broken = !failed && answer.match(SAYS_BROKEN);
  if (broken) problems.push(`says "${broken[0]}"`);
  const bad = question.never && answer.match(question.never);
  if (bad) problems.push(`says "${bad[0]}"`);
  const wrote = person.chats.flatMap((chat) => chat.wrote);
  for (const quote of wrongQuotes(answer, [...lookedUp, ...wrote, question.asks])) {
    problems.push(`quote not looked up: "${quote.slice(0, 80)}"`);
  }
  return problems;
}
