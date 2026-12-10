import { FlawDotError, type LoginSession, type ProjectId } from "@flawdot/core-model";
import { rejectionOf } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { makeKernel } from "./support/fakes.js";

const SENTINEL = "FLAWDOT-COOKIE-SENTINEL-7f3a";

/** A login that remembers what it was asked and answers as the test says. */
function fakeLogin(answer: () => Promise<{ saved: boolean }> = async () => ({ saved: true })) {
  const calls: { url: string; projectId: ProjectId; signal: unknown }[] = [];
  const session: LoginSession = {
    login: async (target, signal) => {
      calls.push({ url: target.url, projectId: target.projectId, signal });
      return answer();
    },
  };
  return { session, calls };
}

describe("login", () => {
  it("asks for the login of the project of the site, with the address as given, and says what was saved", async () => {
    const { session, calls } = fakeLogin();
    const { kernel, storage } = makeKernel({ login: session });
    const signal = new AbortController().signal;

    const result = await kernel.login("https://app.example.com/login?next=/home", signal);

    const project = await storage.projects.getOrCreate("https://app.example.com");
    expect(result).toEqual({ saved: true, projectId: project.id });
    expect(calls).toEqual([
      { url: "https://app.example.com/login?next=/home", projectId: project.id, signal },
    ]);
  });

  it("gives the same project to two addresses of one site, and another to another site or port", async () => {
    const { session, calls } = fakeLogin();
    const { kernel } = makeKernel({ login: session });

    await kernel.login("https://app.example.com/a");
    await kernel.login("https://app.example.com/b");
    await kernel.login("https://app.example.com:8443/a");
    await kernel.login("https://other.example/a");

    const [a, b, port, other] = calls.map((call) => call.projectId);
    expect(a).toBe(b);
    expect(port).not.toBe(a);
    expect(other).not.toBe(a);
  });

  it("tells when there was nothing to save", async () => {
    const { session } = fakeLogin(async () => ({ saved: false }));
    const { kernel } = makeKernel({ login: session });

    expect((await kernel.login("https://example.com/")).saved).toBe(false);
  });

  it("makes no run: a login is not an analysis", async () => {
    const { session } = fakeLogin();
    const { kernel, storage } = makeKernel({ login: session });

    await kernel.login("https://example.com/");

    const project = await storage.projects.getOrCreate("https://example.com");
    expect(await storage.runs.list(project.id)).toEqual([]);
  });

  it.each([
    ["an address that is not http", "file:///etc/passwd"],
    ["an address with a password", `https://user:${SENTINEL}@example.com/`],
    ["text that is not an address", "not an address"],
  ])("refuses %s, and asks nobody", async (_name, address) => {
    const { session, calls } = fakeLogin();
    const { kernel } = makeKernel({ login: session });

    const error = await rejectionOf(() => kernel.login(address));

    expect(error.code).toBe("INVALID_INPUT");
    expect(JSON.stringify(error.toShape())).not.toContain(SENTINEL);
    expect(calls).toEqual([]);
  });

  it("passes on an error of the login as it is", async () => {
    const { session } = fakeLogin(async () => {
      throw new FlawDotError("CANCELLED", "The login was cancelled: nothing was saved.");
    });
    const { kernel } = makeKernel({ login: session });

    expect((await rejectionOf(() => kernel.login("https://example.com/"))).code).toBe("CANCELLED");
  });

  it("hides an error that is not typed: INTERNAL, with words that tell nothing of the site", async () => {
    const { session } = fakeLogin(async () => {
      throw new Error(`cookie ${SENTINEL} at /home/someone/file`);
    });
    const { kernel } = makeKernel({ login: session });

    const error = await rejectionOf(() => kernel.login("https://example.com/"));

    expect(error.code).toBe("INTERNAL");
    expect(JSON.stringify(error.toShape())).not.toContain(SENTINEL);
    expect(error.message).toBe("The login could not be made.");
  });

  it("gives a signal that is never aborted when there is none", async () => {
    const { session, calls } = fakeLogin();
    const { kernel } = makeKernel({ login: session });

    await kernel.login("https://example.com/");

    expect(calls[0]).toMatchObject({ signal: { aborted: false } });
  });
});

describe("login: one window for a site at a time", () => {
  const gated = () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const fake = fakeLogin(async () => {
      await gate;
      return { saved: true };
    });
    return { ...fake, open };
  };

  it("refuses a second login for the same site while the first window is open, and leaves the first alone", async () => {
    const { session, calls, open } = gated();
    const { kernel } = makeKernel({ login: session });
    const first = kernel.login("https://example.com/a");
    await new Promise((resolve) => setTimeout(resolve, 5));

    const error = await rejectionOf(() => kernel.login("https://example.com/b"));
    open();

    expect(error.code).toBe("INVALID_INPUT");
    expect(await first).toMatchObject({ saved: true });
    expect(calls).toHaveLength(1);
  });

  it("lets another site open its own window at the same time", async () => {
    const { session, calls, open } = gated();
    const { kernel } = makeKernel({ login: session });
    const first = kernel.login("https://example.com/");
    const second = kernel.login("https://other.example/");
    await new Promise((resolve) => setTimeout(resolve, 5));
    open();

    await Promise.all([first, second]);

    expect(calls).toHaveLength(2);
  });

  it("lets a new window open once the first is over, whether it ended well or not", async () => {
    let fail = true;
    const { session, calls } = fakeLogin(async () => {
      if (fail) throw new FlawDotError("CANCELLED", "The login was cancelled: nothing was saved.");
      return { saved: true };
    });
    const { kernel } = makeKernel({ login: session });

    await rejectionOf(() => kernel.login("https://example.com/"));
    fail = false;

    expect((await kernel.login("https://example.com/")).saved).toBe(true);
    expect(calls).toHaveLength(2);
  });
});
