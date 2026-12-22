import { chromium, type Browser, type Page } from "playwright-core";
import {
  DEFAULT_VIEWPORTS,
  projectIdSchema,
  SESSION_LIMITS,
  type OriginEntry,
  type SessionState,
} from "@flawdot/core-model";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createLoginSession, type LoginSessionDeps } from "../src/index.js";
import { withContext } from "../src/context.js";
import { LOGIN_SET_PATH, SESSION_SENTINEL } from "./support/fixture-server.js";
import { useBrowserHarness } from "./support/harness.js";
import { idleSignal } from "./support/fakes.js";

// A site that keeps its token in the session storage or in IndexedDB, not in a cookie: what the login by hand reads of
// them, and what a capture puts back. One Chromium for the whole file.
const harness = useBrowserHarness();
// Every test of the login by hand starts a Chromium of its own (the product closes it when the login ends), and on a machine
// that is busy starting one takes tens of seconds: 30 s was the limit of the tests that use the shared browser.
vi.setConfig({ testTimeout: 90_000 });

const PAGE = "/stored-login.html";
const FRAME_PAGE = "/stored-login-frame.html";

const database = {
  name: "auth",
  version: 1,
  stores: [
    {
      name: "tokens",
      autoIncrement: false,
      keyPath: "id",
      records: [{ value: { id: 1, token: SESSION_SENTINEL } }],
      indexes: [{ name: "by-token", keyPath: "token", multiEntry: false, unique: false }],
    },
  ],
};
const entry = (origin: string, over: Partial<OriginEntry> = {}): OriginEntry => ({
  origin,
  localStorage: [],
  ...over,
});
const withLogin = (state: SessionState) => ({
  deps: { artifacts: { ...harness.artifacts, loadSession: async () => state } },
});

describe("a capture of a page whose login is not in a cookie", () => {
  it("is a visitor who is not signed in without a saved login", async () => {
    const capture = await harness.take(PAGE);

    expect(capture.title).toBe("Signed out");
  });

  it("puts the session storage back before the page starts", async () => {
    const origin = harness.server.origin;
    const state = {
      cookies: [],
      origins: [entry(origin, { sessionStorage: [{ name: "token", value: SESSION_SENTINEL }] })],
    };

    const capture = await harness.take(PAGE, withLogin(state));

    expect(capture.title).toBe("Private session");
  });

  it("puts IndexedDB back", async () => {
    const origin = harness.server.origin;
    const state = { cookies: [], origins: [entry(origin, { indexedDB: [database] })] };

    const capture = await harness.take(PAGE, withLogin(state));

    expect(capture.title).toBe("Private idb");
  });

  it("puts both back, and the local storage with them", async () => {
    const origin = harness.server.origin;
    const state = {
      cookies: [],
      origins: [
        entry(origin, {
          localStorage: [{ name: "theme", value: "dark" }],
          sessionStorage: [{ name: "token", value: SESSION_SENTINEL }],
          indexedDB: [database],
        }),
      ],
    };

    const { capture, result } = await harness.inspect(
      PAGE,
      (page) => page.evaluate(() => localStorage.getItem("theme")),
      withLogin(state),
    );

    expect(capture.title).toBe("Private session+idb");
    expect(result).toBe("dark");
  });

  it("puts the session storage back in a frame of the same origin", async () => {
    const origin = harness.server.origin;
    const state = {
      cookies: [],
      origins: [entry(origin, { sessionStorage: [{ name: "token", value: SESSION_SENTINEL }] })],
    };

    const { result } = await harness.inspect(
      FRAME_PAGE,
      async (page) => {
        const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
        await frame?.waitForFunction(() => document.title !== "Signed out");
        return frame?.title();
      },
      withLogin(state),
    );

    expect(result).toBe("Private session");
  });

  it("gives the session storage of one origin to that origin only", async () => {
    const other = new URL(harness.server.origin);
    other.hostname = "localhost";
    const state = {
      cookies: [],
      origins: [
        entry(other.origin, { sessionStorage: [{ name: "token", value: SESSION_SENTINEL }] }),
      ],
    };

    const browser = await harness.provider.get();
    const title = await withContext(
      browser,
      DEFAULT_VIEWPORTS.desktop,
      idleSignal,
      async (context) => {
        const page = await context.newPage();
        await page.goto(`${harness.server.origin}${PAGE}`);
        return page.title();
      },
      state,
    );

    expect(title).toBe("Signed out");
  });

  it("does not put back over what the page wrote itself, when the page is loaded again", async () => {
    const origin = harness.server.origin;
    const state = {
      cookies: [],
      origins: [entry(origin, { sessionStorage: [{ name: "token", value: SESSION_SENTINEL }] })],
    };

    const browser = await harness.provider.get();
    const kept = await withContext(
      browser,
      DEFAULT_VIEWPORTS.desktop,
      idleSignal,
      async (context) => {
        const page = await context.newPage();
        await page.goto(`${origin}${PAGE}`);
        await page.evaluate(() => sessionStorage.setItem("token", "refreshed"));
        await page.reload();
        return page.evaluate(() => sessionStorage.getItem("token"));
      },
      state,
    );

    expect(kept).toBe("refreshed");
  });
});

describe("the login by hand, with the session storage and IndexedDB", () => {
  const project = projectIdSchema.parse("127.0.0.1-" + "2");
  const launched: Browser[] = [];
  const launch = async (): Promise<Browser> => {
    const browser = await chromium.launch({ headless: true });
    launched.push(browser);
    return browser;
  };
  const saved: SessionState[] = [];
  const run = (deps: Partial<LoginSessionDeps>) =>
    createLoginSession({
      launch,
      artifacts: {
        saveSession: async (_projectId, state) => {
          saved.push(state);
        },
      },
      ...deps,
    }).login({ url: `${harness.server.origin}/landing.html`, projectId: project }, idleSignal);

  /** A user does not close the window in the same moment as the site writes its token: the pages tell it every quarter of a second. */
  const SETTLE_MS = 450;
  const writeSession = async (page: Page): Promise<void> => {
    await page.evaluate((token) => sessionStorage.setItem("token", token), SESSION_SENTINEL);
    await page.waitForTimeout(SETTLE_MS);
  };
  const writeIndexedDb = (page: Page, bytes = 0): Promise<void> =>
    page.evaluate(
      async ({ token, padding }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("auth", 1);
          request.onupgradeneeded = () => {
            const store = request.result.createObjectStore("tokens", { keyPath: "id" });
            store.createIndex("by-token", "token");
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        await new Promise<void>((resolve, reject) => {
          const transaction = db.transaction("tokens", "readwrite");
          transaction.objectStore("tokens").put({ id: 1, token, padding: "p".repeat(padding) });
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
        });
        db.close();
      },
      { token: SESSION_SENTINEL, padding: bytes },
    );

  afterAll(async () => {
    await Promise.all(launched.map((browser) => browser.close().catch(() => undefined)));
  });

  it("saves the session storage and IndexedDB of the site, and a capture can use them", async () => {
    saved.length = 0;

    const result = await run({
      actAsUser: async (page) => {
        await page.goto(`${harness.server.origin}${PAGE}`);
        await writeSession(page);
        await writeIndexedDb(page);
      },
    });

    expect(result).toEqual({ saved: true });
    expect(saved[0]?.cookies).toEqual([]);
    const own = saved[0]?.origins.find((origin) => origin.origin === harness.server.origin);
    expect(own?.sessionStorage).toEqual([{ name: "token", value: SESSION_SENTINEL }]);
    expect(own?.indexedDB?.[0]).toMatchObject({ name: "auth", version: 1 });
    expect(own?.indexedDB?.[0]?.stores[0]?.records[0]?.value).toMatchObject({
      id: 1,
      token: SESSION_SENTINEL,
    });

    const capture = await harness.take(PAGE, withLogin(saved[0] as SessionState));
    expect(capture.title).toBe("Private session+idb");
  });

  it("reads the session storage of a frame of the same origin", async () => {
    saved.length = 0;

    await run({
      actAsUser: async (page) => {
        await page.goto(`${harness.server.origin}${FRAME_PAGE}`);
        // The frame is there when the page says so, not when the machine happens to be quick: on a busy one the page can be
        // asked before its iframe is attached, and the token would be written to nothing.
        await page.waitForFunction(() => window.frames.length > 0);
        const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
        await frame?.waitForLoadState("domcontentloaded");
        await frame?.evaluate((token) => sessionStorage.setItem("token", token), SESSION_SENTINEL);
        await page.waitForTimeout(SETTLE_MS);
      },
    });

    const own = saved[0]?.origins.find((origin) => origin.origin === harness.server.origin);
    expect(own?.sessionStorage).toEqual([{ name: "token", value: SESSION_SENTINEL }]);
  });

  it("saves the session storage of the site only, not that of another origin", async () => {
    saved.length = 0;
    const other = new URL(harness.server.origin);
    other.hostname = "localhost";

    await run({
      actAsUser: async (page) => {
        await page.goto(`${harness.server.origin}${LOGIN_SET_PATH}`);
        await writeSession(page);
        await page.goto(`${other.origin}${PAGE}`);
        await page.evaluate(() => sessionStorage.setItem("other", "secret-of-another-site"));
        // A page of another site that says it is the site: its words are not taken, whatever it calls the binding with.
        await page.evaluate((claimed) => {
          const report = (window as unknown as Record<string, (o: string, i: unknown) => void>)[
            "__flawdotReportSessionStorage"
          ];
          report?.(claimed, [{ name: "token", value: "planted-by-another-site" }]);
        }, harness.server.origin);
        await page.waitForTimeout(SETTLE_MS);
      },
    });

    const origins = saved[0]?.origins.map((origin) => origin.origin);
    expect(origins).toEqual([harness.server.origin]);
    expect(JSON.stringify(saved[0])).not.toContain("secret-of-another-site");
    expect(JSON.stringify(saved[0])).not.toContain("planted-by-another-site");
  });

  it("keeps the session storage that was read before a page moved on and closed", async () => {
    saved.length = 0;

    await run({
      actAsUser: async (page) => {
        await page.goto(`${harness.server.origin}${PAGE}`);
        await writeSession(page);
        await page.goto("about:blank");
      },
    });

    const own = saved[0]?.origins.find((origin) => origin.origin === harness.server.origin);
    expect(own?.sessionStorage).toEqual([{ name: "token", value: SESSION_SENTINEL }]);
  });

  it("saves the rest of a login when its IndexedDB is too big for the file", async () => {
    saved.length = 0;

    const result = await run({
      actAsUser: async (page) => {
        await page.goto(`${harness.server.origin}${LOGIN_SET_PATH}`);
        // The big IndexedDB comes first: every reading after it has to leave it out to keep the rest.
        await writeIndexedDb(page, SESSION_LIMITS.totalChars + 1);
        await writeSession(page);
      },
    });

    expect(result).toEqual({ saved: true });
    const own = saved[0]?.origins.find((origin) => origin.origin === harness.server.origin);
    expect(saved[0]?.cookies.map((cookie) => cookie.name)).toEqual(["sid"]);
    expect(own?.sessionStorage).toEqual([{ name: "token", value: SESSION_SENTINEL }]);
    expect(own?.indexedDB).toBeUndefined();
    expect(JSON.stringify(saved[0]).length).toBeLessThanOrEqual(SESSION_LIMITS.totalChars);
  });

  it("saves nothing, and says so, when nothing was kept", async () => {
    saved.length = 0;

    expect(await run({ actAsUser: async () => undefined })).toEqual({ saved: false });
    expect(saved).toEqual([]);
  });
});
