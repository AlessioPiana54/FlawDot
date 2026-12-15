import { afterEach, describe, expect, it, vi } from "vitest";
import { FlawDotError, type AbortSignalLike, type ProjectId } from "@flawdot/core-model";
import { createDiscoveryMemory } from "../src/discoveries.js";
import { createLoginRegistry } from "../src/logins.js";
import { createRequestQueue } from "../src/request-queue.js";
import { createRunRegistry } from "../src/runs.js";
import { createLoginTool } from "../src/tools/login.js";
import { connect, textOf, type ConnectOptions, type Connected } from "./support/connect.js";
import { stubKernel } from "./support/stub-kernel.js";

let current: Connected | undefined;
const start = async (options: ConnectOptions = {}): Promise<Connected> => {
  current = await connect({}, options);
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const PROJECT = "shop.example" as ProjectId;
const SITE = "https://shop.example/";
const login = (c: Connected, url = SITE) =>
  c.client.callTool({ name: "flawdot_login", arguments: { url } });

/** A login that the test ends by hand, like a window that the user closes. */
function window_() {
  let close!: (saved: boolean) => void;
  let fail!: (error: unknown) => void;
  let seen: AbortSignalLike | undefined;
  const done = new Promise<{ saved: boolean; projectId: ProjectId }>((resolve, reject) => {
    close = (saved) => resolve({ saved, projectId: PROJECT });
    fail = reject;
  });
  done.catch(() => undefined);
  const fn = vi.fn((_url: string, signal?: AbortSignalLike) => {
    seen = signal;
    // Like the login of the kernel: a window that is told to stop closes and the login ends as cancelled.
    signal?.addEventListener("abort", () => {
      fail(new FlawDotError("CANCELLED", "The login was stopped."));
    });
    return done;
  });
  return { fn, close, fail, signal: () => seen };
}

describe("flawdot_login, while the user has not closed the window", () => {
  it("says that it is still waiting, and that the same call can be made again, and it is not an error", async () => {
    const w = window_();
    const c = await start({ kernel: { login: w.fn } });

    const result = await login(c);

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("Still waiting");
    expect(text).toContain("https://shop.example");
    expect(text).toContain("flawdot_login again");
  });

  it("joins the window that is open when it is called again, and opens no second window", async () => {
    const w = window_();
    const c = await start({ kernel: { login: w.fn } });
    await login(c);

    const again = login(c);
    w.close(true);

    expect(textOf(await again)).toContain("Login saved");
    expect(w.fn).toHaveBeenCalledOnce();
  });

  it("tells the result of a login that ended while nobody waited, and then opens a new one", async () => {
    const w = window_();
    const c = await start({ kernel: { login: w.fn } });
    await login(c);
    w.close(true);

    const later = await login(c);
    expect(textOf(later)).toContain("Login saved");
    expect(w.fn).toHaveBeenCalledOnce();

    await login(c);
    expect(w.fn).toHaveBeenCalledTimes(2);
  });

  it("tells the error of a login that failed while nobody waited, once", async () => {
    const w = window_();
    const c = await start({ kernel: { login: w.fn } });
    await login(c);
    w.fail(new FlawDotError("TIMEOUT", "The window was open for too long."));

    const result = await login(c);

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("open for too long");
  });

  it("keeps one window for each site", async () => {
    const w = window_();
    const c = await start({ kernel: { login: w.fn } });

    await login(c, "https://shop.example/");
    await login(c, "https://other.example/");

    expect(w.fn).toHaveBeenCalledTimes(2);
  });

  it("does not close the window when the call that waits is cancelled: only the wait ends", async () => {
    const w = window_();
    const tool = createLoginTool({
      flawdot: { ...stubKernel(), analyze: vi.fn(), report: vi.fn(), login: w.fn },
      settings: { get: vi.fn() },
      images: vi.fn(),
      ai: { kind: "none" },
      inbox: createRequestQueue(),
      log: () => undefined,
      runs: createRunRegistry(),
      discoveries: createDiscoveryMemory(),
      logins: createLoginRegistry(),
      waitMs: 60_000,
    });
    const controller = new AbortController();

    const waiting = tool.run({ url: SITE }, { signal: controller.signal });
    controller.abort();
    const result = await waiting;

    expect(textOf(result)).toContain("wait was cancelled");
    expect(w.signal()?.aborted).toBe(false);
  });
});

describe("flawdot_login, when the server stops", () => {
  it("closes the window that is open and waits for the login to end", async () => {
    let ended = false;
    const fn = vi.fn(
      (_url: string, signal?: AbortSignalLike) =>
        new Promise<{ saved: boolean; projectId: ProjectId }>((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            setTimeout(() => {
              ended = true;
              reject(new FlawDotError("CANCELLED", "The login was stopped."));
            }, 20);
          });
        }),
    );
    const c = await start({ kernel: { login: fn } });
    await login(c);

    await c.server.stop();

    expect(ended).toBe(true);
  });
});
