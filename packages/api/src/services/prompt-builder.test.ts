import { expect, test } from "bun:test";
import { buildSystemPrompt } from "./prompt-builder";

const prompt = (bible_translation: "NIV" | "KJV") =>
  buildSystemPrompt("jesus", "Jesus", "Teacher", { bible_translation });

test("a saved version the app no longer offers is not named to the model", () => {
  expect(prompt("NIV")).not.toContain("NIV");
  expect(prompt("KJV")).toContain("prefer the KJV translation");
});
