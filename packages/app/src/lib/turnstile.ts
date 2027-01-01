type Turnstile = {
  render(box: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const siteKey = () => import.meta.env.VITE_TURNSTILE_SITE_KEY;
/** Without a site key everyone signs in first. */
export const visitorsCanWrite = () => !!siteKey();

let loading: Promise<void> | undefined;
function load() {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => resolve();
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject();
    };
    document.head.append(script);
  });
  return loading;
}

/** Checks that a person is writing. Each token is good for one message: call `again` for the next one. */
export function startCheck(box: HTMLElement, onClickNeeded: (needed: boolean) => void) {
  let id: string | undefined;
  let stopped = false;
  let give: (token: string) => void;
  let fail: () => void;
  let next: Promise<string>;

  const expect = () => {
    next = new Promise((resolve, reject) => {
      give = resolve;
      fail = () => reject(new Error("check"));
    });
    next.catch(() => {});
  };
  const begin = async () => {
    expect();
    onClickNeeded(false);
    if (id) return window.turnstile?.reset(id);
    try {
      await load();
      if (stopped) return;
      id = window.turnstile?.render(box, {
        sitekey: siteKey(),
        // Shows a box only when the person must click something.
        appearance: "interaction-only",
        callback: (token: string) => {
          onClickNeeded(false);
          give(token);
          // After an error Turnstile tries again by itself: this token is then the good one.
          next = Promise.resolve(token);
        },
        // A new token comes by itself.
        "expired-callback": expect,
        "before-interactive-callback": () => onClickNeeded(true),
        "after-interactive-callback": () => onClickNeeded(false),
        "unsupported-callback": () => fail(),
        "error-callback": () => {
          fail();
          return true;
        },
      });
    } catch {
      fail();
    }
  };
  begin();

  return {
    token: () => next,
    again: begin,
    stop() {
      stopped = true;
      if (id) window.turnstile?.remove(id);
      id = undefined;
    },
  };
}
