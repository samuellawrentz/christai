import { afterAll, beforeEach, expect, setSystemTime, test } from "bun:test";
import { VisitorCounter } from "./counter";

let stored: Map<string, unknown>;
let alarm = 0;
let counter: VisitorCounter;
const send = async (address: string, secondsLater = 7) => {
  setSystemTime(Date.now() + secondsLater * 1000);
  const request = new Request("http://counter", { method: "POST", body: address });
  return (await counter.fetch(request)).text();
};

beforeEach(() => {
  setSystemTime(new Date("2027-01-02T10:00:00Z"));
  stored = new Map();
  const storage = {
    get: async (key: string) => stored.get(key) as never,
    put: async (key: string, value: unknown) => void stored.set(key, value),
    setAlarm: async (time: number) => {
      alarm = time;
    },
  };
  counter = new VisitorCounter({ storage });
});
afterAll(() => {
  setSystemTime();
});

test("one address gets 20 messages a day, everyone together 1000, and the next day starts new", async () => {
  for (let i = 0; i < 20; i++) expect(await send("home")).toBe("ok");
  expect(await send("home")).toBe("address");
  for (let i = 0; i < 980; i++) expect(await send(`phone ${i}`)).toBe("ok");
  expect(await send("one more")).toBe("day");

  setSystemTime(new Date("2027-01-03T00:00:00Z"));
  expect(await send("home")).toBe("ok");
});

test("sixty messages are the most in one minute", async () => {
  for (let i = 0; i < 60; i++) expect(await send(`phone ${i}`, 0.25)).toBe("ok");
  expect(await send("one more", 1)).toBe("busy");
  expect(await send("one more", 60)).toBe("ok");
});

test("midnight does not open a second sixty", async () => {
  setSystemTime(new Date("2027-01-02T23:59:40Z"));
  for (let i = 0; i < 60; i++) expect(await send(`phone ${i}`, 0.25)).toBe("ok");
  await counter.alarm();
  expect(await send("one more", 15)).toBe("busy");
});

test("the addresses are deleted at the end of the day", async () => {
  await send("home");
  expect(new Date(alarm).toISOString()).toBe("2027-01-03T00:00:00.000Z");
  await counter.alarm();
  expect(JSON.stringify([...stored.values()])).not.toContain("home");
});
