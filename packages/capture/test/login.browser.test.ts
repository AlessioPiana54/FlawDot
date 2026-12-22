import { chromium, type Browser } from "playwright-core";
import {
  FlawDotError,
  projectIdSchema,
  type AbortSignalLike,
  type SessionState,
} from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import { createLoginSession, createRenderedLinks, type LoginSessionDeps } from "../src/index.js";
import { LOGIN_SET_PATH, PRIVATE_PATH, SESSION_SENTINEL } from "./support/fixture-server.js";
import { useBrowserHarness } from "./support/harness.js";
import { idleSignal, rejectionOf } from "./support/fakes.js";

// A site that needs a login: what the saved login of the user gives to a capture and to the reader of links of discovery.
// One Chromium for the whole file.
const harness = useBrowserHarness();
// Every test of the login by hand starts a Chromium of its own (the product closes it when the login ends), and on a machine
// that is busy starting one takes tens of seconds: 30 s was the limit of the tests that use the shared browser.
vi.setConfig({ testTimeout: 90_000 });

const cookie = (value: string, domain = "127.0.0.1") => ({
  name: "sid",
  value,
  domain,
  path: "/",
  expires: -1,
  httpOnly: true,
  secure: false,
  sameSite: "Lax" as const,
});
const stateOf = (value: string, domain?: string): SessionState => ({
  cookies: [cookie(value, domain)],
  origins: [],
});
/** A store that hands out one login, or fails the way the test says. */
const withLogin = (load: () => Promise<SessionState | null>) => ({
  deps: { artifacts: { ...harness.artifacts, loadSession: load } },
});

describe("a capture of a page that needs a login", () => {
  it("says LOGIN_REQUIRED when there is no saved login", async () => {
    const error = await rejectionOf(
      harness.take(
        PRIVATE_PATH,
        withLogin(async () => null),
      ),
    );

    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect((error as FlawDotError).message).toContain("Log in to the site, then analyze it again");
  });

  it("captures the page as the user who is logged in sees it", async () => {
    const capture = await harness.take(
      PRIVATE_PATH,
      withLogin(async () => stateOf(SESSION_SENTINEL)),
    );

    expect(capture.title).toBe("Private");
  });

  it("says that the saved login no longer works when the site still asks for one, and does not name its value", async () => {
    const error = await rejectionOf(
      harness.take(
        PRIVATE_PATH,
        withLogin(async () => stateOf("an-old-value")),
      ),
    );

    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect((error as FlawDotError).message).toContain("no longer works");
    expect(JSON.stringify((error as FlawDotError).toShape())).not.toContain("an-old-value");
  });

  it("does not send the cookies of another site: the page is seen by a visitor who is not logged in", async () => {
    const error = await rejectionOf(
      harness.take(
        PRIVATE_PATH,
        withLogin(async () => stateOf(SESSION_SENTINEL, "other.example")),
      ),
    );

    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect((error as FlawDotError).message).not.toContain("no longer works");
  });

  it("goes on without a login when the file cannot be read, and the message still says to log in", async () => {
    const error = await rejectionOf(
      harness.take(
        PRIVATE_PATH,
        withLogin(async () => {
          throw new FlawDotError(
            "INVALID_INPUT",
            "The saved login of this site cannot be read: log in again.",
          );
        }),
      ),
    );

    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
  });

  it("does not hide a failure of the store: a page seen by the wrong visitor is worse than no page", async () => {
    const error = await rejectionOf(
      harness.take(
        PRIVATE_PATH,
        withLogin(async () => {
          throw new FlawDotError("INTERNAL", "The saved login could not be read.");
        }),
      ),
    );

    expect(error).toMatchObject({ code: "INTERNAL" });
  });

  it("gives a page that is public the same capture with and without a login", async () => {
    const without = await harness.take(
      "/landing.html",
      withLogin(async () => null),
    );
    const logged = await harness.take(
      "/landing.html",
      withLogin(async () => stateOf(SESSION_SENTINEL)),
    );

    expect(logged.title).toBe(without.title);
    expect(logged.elements.map((e) => e.name)).toEqual(without.elements.map((e) => e.name));
  });
});

describe("the reader of links of discovery, with a saved login", () => {
  const reader = (login?: SessionState) =>
    createRenderedLinks({
      browser: harness.provider,
      ...(login === undefined ? {} : { loginFor: async () => login }),
    });
  const at = (path: string): string => `${harness.server.origin}${path}`;

  it("cannot read the page of a site that needs a login without it", async () => {
    await expect(reader().get(at(PRIVATE_PATH), idleSignal)).rejects.toBeInstanceOf(FlawDotError);
  });

  it("reads the links of that page when the login is there", async () => {
    const page = await reader(stateOf(SESSION_SENTINEL)).get(at(PRIVATE_PATH), idleSignal);

    expect(page.links).toEqual([at("/__private/next")]);
  });

  it("asks the store for the origin of the address, and nothing else", async () => {
    const asked: string[] = [];
    const links = createRenderedLinks({
      browser: harness.provider,
      loginFor: async (origin) => {
        asked.push(origin);
        return stateOf(SESSION_SENTINEL);
      },
    });

    await links.get(at(`${PRIVATE_PATH}?token=SECRET`), idleSignal);

    expect(asked).toEqual([harness.server.origin]);
  });
});

describe("the fixture that sets the cookie of a login", () => {
  it("sets the cookie that the private page wants", async () => {
    const response = await fetch(`${harness.server.origin}${LOGIN_SET_PATH}`);

    expect(response.headers.get("set-cookie")).toContain(`sid=${SESSION_SENTINEL}`);
  });
});

describe("the login by hand", () => {
  const project = projectIdSchema.parse("127.0.0.1-" + "1");
  const launched: Browser[] = [];
  /** A browser without a window, kept to see that it is closed at the end. */
  const launch = async (): Promise<Browser> => {
    const browser = await chromium.launch({ headless: true });
    launched.push(browser);
    return browser;
  };
  const saved: { projectId: string; state: SessionState }[] = [];
  const session = (extra: Partial<LoginSessionDeps> = {}) =>
    createLoginSession({
      launch,
      artifacts: {
        saveSession: async (projectId, state) => {
          saved.push({ projectId, state });
        },
      },
      ...extra,
    });
  const run = (deps: Partial<LoginSessionDeps>, signal: AbortSignalLike = idleSignal) =>
    session(deps).login(
      { url: `${harness.server.origin}/landing.html`, projectId: project },
      signal,
    );
  const logIn = async (page: import("playwright-core").Page): Promise<void> => {
    await page.goto(`${harness.server.origin}${LOGIN_SET_PATH}`);
  };

  it("saves what the site kept when the user closes the window, and tells it was saved", async () => {
    saved.length = 0;

    const result = await run({ actAsUser: logIn });

    expect(result).toEqual({ saved: true });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.projectId).toBe(project);
    expect(saved[0]?.state.cookies.map((c) => [c.name, c.value])).toEqual([
      ["sid", SESSION_SENTINEL],
    ]);
  });

  it("saves nothing when the user closes the window without a login, and tells it", async () => {
    saved.length = 0;

    expect(await run({ actAsUser: async () => undefined })).toEqual({ saved: false });
    expect(saved).toEqual([]);
  });

  it("saves the cookies of the site and no others", async () => {
    saved.length = 0;

    await run({
      actAsUser: async (page) => {
        await logIn(page);
        await page
          .context()
          .addCookies([{ name: "other", value: "x", domain: "other.example", path: "/" }]);
      },
    });

    expect(saved[0]?.state.cookies.map((c) => c.name)).toEqual(["sid"]);
  });

  it("keeps the login even when the browser holds a great many cookies of other sites", async () => {
    saved.length = 0;

    const result = await run({
      actAsUser: async (page) => {
        await logIn(page);
        const trackers = Array.from({ length: 350 }, (_, n) => ({
          name: `t${String(n)}`,
          value: "x",
          domain: `tracker${String(n)}.example`,
          path: "/",
        }));
        await page.context().addCookies(trackers);
      },
    });

    expect(result).toEqual({ saved: true });
    expect(saved[0]?.state.cookies.map((c) => c.name)).toEqual(["sid"]);
  });

  it("is cancelled without saving when the user cancels, and closes its browser", async () => {
    saved.length = 0;
    const controller = new AbortController();

    const error = await rejectionOf(
      run(
        {
          actAsUser: async (page) => {
            await logIn(page);
            controller.abort();
          },
        },
        controller.signal,
      ),
    );

    expect(error).toMatchObject({ code: "CANCELLED" });
    expect(saved).toEqual([]);
    expect(launched.at(-1)?.isConnected()).toBe(false);
  });

  it("does not even start a browser when it is already cancelled", async () => {
    const before = launched.length;
    const controller = new AbortController();
    controller.abort();

    await expect(run({ actAsUser: logIn }, controller.signal)).rejects.toMatchObject({
      code: "CANCELLED",
    });
    expect(launched.length).toBe(before);
  });

  it("saves what there is when the time is up", async () => {
    saved.length = 0;

    const result = await run({
      // The time is long enough for a slow machine to log in, and the stand-in stays past it.
      timeoutMs: 1500,
      actAsUser: async (page) => {
        await logIn(page);
        await new Promise((resolve) => setTimeout(resolve, 2200));
      },
    });

    expect(result).toEqual({ saved: true });
    expect(saved[0]?.state.cookies).toHaveLength(1);
  });

  it("closes the browser when the user closes the window", async () => {
    await run({ actAsUser: logIn });

    expect(launched.at(-1)?.isConnected()).toBe(false);
  });

  it("says INTERNAL, with the fixed words and without the cause, when the browser cannot start", async () => {
    const error = (await rejectionOf(
      run({
        launch: async () => {
          throw new Error(`/home/secret/path ${SESSION_SENTINEL}`);
        },
      }),
    )) as FlawDotError;

    expect(error.code).toBe("INTERNAL");
    expect(JSON.stringify(error.toShape())).not.toContain("secret");
    expect(JSON.stringify(error.toShape())).not.toContain(SESSION_SENTINEL);
  });

  it.each([
    ["an address that is not http", "file:///etc/passwd"],
    ["an address with a password", "https://user:secret@example.com/"],
  ])("refuses %s before a browser is started", async (_name, url) => {
    const before = launched.length;

    const error = await rejectionOf(session().login({ url, projectId: project }, idleSignal));

    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect(launched.length).toBe(before);
  });

  it("does not put what the store says in its own error, when the file cannot be saved", async () => {
    const error = (await rejectionOf(
      createLoginSession({
        launch,
        artifacts: {
          saveSession: async () => {
            throw new FlawDotError("INTERNAL", "The login could not be saved.");
          },
        },
        actAsUser: logIn,
      }).login({ url: `${harness.server.origin}/landing.html`, projectId: project }, idleSignal),
    )) as FlawDotError;

    expect(error.code).toBe("INTERNAL");
    expect(JSON.stringify(error.toShape())).not.toContain(SESSION_SENTINEL);
  });
});
