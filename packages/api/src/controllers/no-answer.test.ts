import { afterAll, beforeEach, expect, setSystemTime, spyOn, test } from "bun:test";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_ANON_KEY = "anon";

let logged: string[] = [];
const spies = (["log", "warn", "error"] as const).map((level) =>
  spyOn(console, level).mockImplementation((line) => void logged.push(line)),
);
afterAll(() => {
  for (const spy of spies) spy.mockRestore();
  setSystemTime();
});

const { default: worker } = await import("../worker");

const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const tell = async (body: string, agent = SAFARI, headers = {}) => {
  const res = await worker.fetch(
    new Request("http://api.test/no-answer", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=UTF-8",
        "Content-Length": String(body.length),
        "User-Agent": agent,
        ...headers,
      },
      body,
    }),
  );
  await Bun.sleep(1); // The request log writes after the response.
  return res.status;
};

let day = 1;
beforeEach(() => {
  logged = [];
  setSystemTime(new Date(Date.UTC(2027, 0, ++day)));
});

test("a report becomes one line with the chat, the code and the browser family", async () => {
  expect(await tell("visitor 0")).toBe(204);
  expect(await tell("member 500", SAFARI.replace("Version/19.0", "CriOS/150.0"))).toBe(204);
  expect(await tell("visitor check", "curl, my divorce")).toBe(204);
  expect(logged.map((line) => line.slice(line.indexOf("{")))).toEqual([
    '{"chat":"visitor","code":"0","browser":"Safari"}',
    '{"chat":"member","code":"500","browser":"CriOS"}',
    '{"chat":"visitor","code":"check","browser":"other"}',
  ]);
});

test("anything else is refused and not logged", async () => {
  for (const body of [
    "",
    "my divorce",
    "visitor 0\nx",
    "member 5000",
    `visitor 0${" ".repeat(99)}`,
  ]) {
    expect(await tell(body)).toBe(400);
  }
  expect(await tell("visitor 0", SAFARI, { "Content-Length": "9999" })).toBe(400);
  expect(logged).toEqual([]);
});

test("many reports in one minute write only ten lines", async () => {
  for (let i = 0; i < 30; i++) expect(await tell("visitor 0")).toBe(204);
  expect(logged).toHaveLength(10);
  setSystemTime(new Date(Date.now() + 60_000));
  await tell("visitor 0");
  expect(logged).toHaveLength(11);
});
