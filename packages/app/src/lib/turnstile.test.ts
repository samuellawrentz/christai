import { afterAll, expect, test } from "bun:test";
import { startCheck } from "./turnstile";

type Callbacks = Record<string, (token?: string) => void>;
const realWindow = globalThis.window;
afterAll(() => {
  globalThis.window = realWindow;
});

async function open() {
  let widget: Callbacks = {};
  let resets = 0;
  let clickNeeded = false;
  globalThis.window = {
    turnstile: {
      render: (_box: unknown, options: Callbacks) => {
        widget = options;
        return "id";
      },
      reset: () => resets++,
      remove() {},
    },
  } as unknown as typeof window;
  const check = startCheck({} as HTMLElement, (needed) => {
    clickNeeded = needed;
  });
  await Bun.sleep(0);
  return { check, widget, resets: () => resets, clickNeeded: () => clickNeeded };
}

test("each message gets its own token", async () => {
  const { check, widget, resets } = await open();
  const first = check.token();
  widget.callback?.("one");
  expect(await first).toBe("one");
  expect(resets()).toBe(0);

  check.again();
  expect(resets()).toBe(1);
  const second = check.token();
  widget.callback?.("two");
  expect(await second).toBe("two");
});

test("an old token is not used", async () => {
  const { check, widget } = await open();
  widget.callback?.("old");
  widget["expired-callback"]?.();
  const token = check.token();
  widget.callback?.("new");
  expect(await token).toBe("new");
});

test("an error ends the wait, and a token that comes after it still counts", async () => {
  const { check, widget } = await open();
  const waiting = check.token();
  widget["error-callback"]?.();
  await expect(waiting).rejects.toThrow("check");

  widget["error-callback"]?.();
  widget.callback?.("late");
  expect(await check.token()).toBe("late");
});

test("a check that fails while it waits for a click does not ask for one in the next check, nor does a check that passed", async () => {
  const { check, widget, clickNeeded } = await open();
  widget["before-interactive-callback"]?.();
  expect(clickNeeded()).toBe(true);
  widget["error-callback"]?.();
  check.again();
  expect(clickNeeded()).toBe(false);

  widget["before-interactive-callback"]?.();
  widget.callback?.("token");
  expect(clickNeeded()).toBe(false);
});
