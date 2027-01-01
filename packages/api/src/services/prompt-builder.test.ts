import { expect, test } from "bun:test";
import { buildSystemPrompt } from "./prompt-builder";

const promptWith = (preferences: object) =>
  buildSystemPrompt("jesus", "Jesus", "Teacher", preferences);
const prompt = (bible_translation: "NIV" | "KJV") => promptWith({ bible_translation });

test("a saved version the app no longer offers is not named to the model", () => {
  expect(prompt("NIV")).not.toContain("NIV");
  expect(prompt("KJV")).toContain("prefer the KJV translation");
});

test("the model hears only what the user chose", () => {
  const nothing = promptWith({});
  expect(nothing).not.toContain("## User Preferences");
  // Accounts can still have pronouns from before.
  expect(promptWith({ theme: "dark", pronouns: "he/him" })).toBe(nothing);

  const warm = promptWith({ tone: "warm" }).slice(nothing.length);
  expect(warm).toContain("warm, nurturing tone");
  expect(warm).not.toMatch(/pronouns|adult/);
  expect(promptWith({ age_group: "child" })).toContain("The user is a child.");
});
