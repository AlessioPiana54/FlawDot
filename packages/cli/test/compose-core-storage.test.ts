import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserProvider } from "@flawdot/capture";
import { FlawDotError, singlePagePlan, type KeyVault } from "@flawdot/core-model";
import { composeCore, type CoreGraph, type CoreOptions } from "../src/compose-core.js";
import { listenOnSafePort } from "@flawdot/test-support";

// Opening the database of the home folder makes its files private with the tools of the system, and starting a tool took
// 6-7 s when every core was busy with the browser tests of a full `check:task`: the default limit of 5 s was not enough.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let home: string;
const opened: CoreGraph[] = [];
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "flawdot-core-db-"));
});
afterEach(async () => {
  // A database that is open keeps its folder on Windows: close what the test opened before the folder goes.
  for (const core of opened.splice(0)) await core.close().catch(() => undefined);
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const compose = (options: CoreOptions): CoreGraph => {
  const core = composeCore(options);
  opened.push(core);
  return core;
};

/** A browser that cannot start: a capture fails, and that is a result that is saved. */
const brokenBrowser = (closeFails = false): BrowserProvider => ({
  get: () => Promise.reject(new FlawDotError("INTERNAL", "Could not start Chromium.")),
  close: () => (closeFails ? Promise.reject(new Error("could not close")) : Promise.resolve()),
});

const plan = singlePagePlan("http://127.0.0.1:9/", {
  viewports: ["desktop"],
  language: "en",
  ai: { kind: "none" },
});

describe("composeCore keeps what it analyzes in the database of the home folder", () => {
  it("makes the database in the home folder", async () => {
    const core = compose({ home, browser: brokenBrowser() });
    await core.createKernel("mcp").analyze(plan).done;

    expect(existsSync(join(home, "flawdot.db"))).toBe(true);
  });

  it("lets a second start of FlawDot see the run, the site and the report of the first", async () => {
    const first = compose({ home, browser: brokenBrowser() });
    const kernel = first.createKernel("mcp");
    const handle = kernel.analyze(plan);
    await handle.done;
    await first.close();

    const second = compose({ home, browser: brokenBrowser() }).createKernel("mcp");

    const projects = await second.projects();
    expect(projects.map((project) => project.origin)).toEqual(["http://127.0.0.1:9"]);
    const runs = await second.history(projects[0]?.id as NonNullable<(typeof projects)[0]>["id"]);
    expect(runs.map((run) => run.runId)).toEqual([handle.runId]);
    expect((await second.report(handle.runId)).run.id).toBe(handle.runId);
  });

  it("keeps the settings that the user changed", async () => {
    const first = compose({ home, browser: brokenBrowser() });
    await first.createKernel("mcp").settings.update({ defaultLanguage: "it" });
    await first.close();

    const settings = await compose({ home, browser: brokenBrowser() }).settings.get();

    expect(settings.defaultLanguage).toBe("it");
  });
});

describe("looking at a site does not save it", () => {
  it("does not make a project when discovery reads a page that a script builds, because nothing was analyzed", async () => {
    // A page with no link and no sitemap: discovery turns to the browser, which asks for the login of the site first.
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<!doctype html><title>shell</title><div id=app></div>");
    });
    await listenOnSafePort(server);
    try {
      const { port } = server.address() as AddressInfo;
      const kernel = compose({ home, browser: brokenBrowser() }).createKernel("mcp");

      await kernel
        .discover(
          `http://127.0.0.1:${String(port)}/`,
          { coverage: "site", viewports: ["desktop"], ai: { kind: "none" }, limit: 20 },
          new AbortController().signal,
        )
        .catch(() => undefined); // the browser cannot start here: what counts is what was saved

      expect(await kernel.projects()).toEqual([]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe("closing what composeCore built", () => {
  it("closes the database too, so that nothing can be saved after it", async () => {
    const core = compose({ home, browser: brokenBrowser() });
    const kernel = core.createKernel("mcp");

    await core.close();

    await expect(kernel.projects()).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("closes the database even when the browser fails to close, and still says that it failed", async () => {
    const core = compose({ home, browser: brokenBrowser(true) });
    const kernel = core.createKernel("mcp");

    await expect(core.close()).rejects.toThrow("could not close");

    await expect(kernel.projects()).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("can be closed twice", async () => {
    const core = compose({ home, browser: brokenBrowser() });

    await core.close();

    await expect(core.close()).resolves.toBeUndefined();
  });
});

describe("a home folder that cannot hold the database", () => {
  it("is an INTERNAL error that says so, as soon as FlawDot is composed", () => {
    // The home is a file: the folder of the database cannot be made in it.
    const file = join(home, "not-a-folder");
    writeFileSync(file, "x");

    expect(() => composeCore({ home: file, browser: brokenBrowser() })).toThrowError(
      expect.objectContaining({ code: "INTERNAL" }) as Error,
    );
  });
});

// The logins are sealed with a key. The composition gives the store a key store that is asked only when a login is there.
describe("composeCore seals the saved logins", () => {
  const spy = () => {
    const calls = { get: 0, getOrCreate: 0 };
    const key = new Uint8Array(32).fill(5);
    const keyVault: KeyVault = {
      get: () => {
        calls.get += 1;
        return Promise.resolve(key);
      },
      getOrCreate: () => {
        calls.getOrCreate += 1;
        return Promise.resolve(key);
      },
      clear: () => Promise.resolve(),
    };
    return { keyVault, calls };
  };

  it("does not ask for the key, nor make a file for it, when no login was ever saved", async () => {
    const { keyVault, calls } = spy();
    await compose({ home, browser: brokenBrowser(), keyVault }).createKernel("mcp").analyze(plan)
      .done;
    expect(calls).toEqual({ get: 0, getOrCreate: 0 });

    // The key that the composition makes by itself is lazy too: it leaves nothing in the home folder until a login is used.
    const plain = compose({ home: join(home, "second"), browser: brokenBrowser() });
    await plain.createKernel("mcp").analyze(plan).done;
    expect(existsSync(join(home, "second", "session-key"))).toBe(false);
    expect(existsSync(join(home, "second", "session-key.lock"))).toBe(false);
  });

  it("uses the key that it was given to seal a login that an earlier version saved in the clear", async () => {
    const { keyVault, calls } = spy();
    // An earlier version wrote the port after "-": the folder is moved to the id with "~" the first time it is used.
    const legacy = join(home, "artifacts", "sessions", "project-127.0.0.1-9");
    mkdirSync(legacy, { recursive: true });
    const file = join(home, "artifacts", "sessions", "project-127.0.0.1~9", "storage-state.json");
    writeFileSync(
      join(legacy, "storage-state.json"),
      JSON.stringify({
        cookies: [
          {
            name: "sid",
            value: "CLEAR-VALUE-123",
            domain: "127.0.0.1",
            path: "/",
            expires: -1,
            httpOnly: true,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [],
      }),
    );

    await compose({ home, browser: brokenBrowser(), keyVault }).createKernel("mcp").analyze(plan)
      .done;

    expect(calls.getOrCreate).toBeGreaterThan(0);
    const after = readFileSync(file, "utf8");
    expect(after.startsWith("FDSESS1.")).toBe(true);
    expect(after).not.toContain("CLEAR-VALUE-123");
    expect(existsSync(join(legacy, "storage-state.json"))).toBe(false); // the login moved; the folder may stay
  });

  it("seals a login in the clear that is already in the folder of the id with ~", async () => {
    const { keyVault } = spy();
    const folder = join(home, "artifacts", "sessions", "project-127.0.0.1~9");
    mkdirSync(folder, { recursive: true });
    const file = join(folder, "storage-state.json");
    writeFileSync(file, JSON.stringify({ cookies: [], origins: [] }));

    await compose({ home, browser: brokenBrowser(), keyVault }).createKernel("mcp").analyze(plan)
      .done;

    expect(readFileSync(file, "utf8").startsWith("FDSESS1.")).toBe(true);
  });
});

describe("two starts of FlawDot on the same home folder", () => {
  it("stop each other's analyses: the request is written in the database and the run ends as cancelled", async () => {
    // A browser that does not answer until the test says so: the analysis of the first start waits for a page.
    let release: () => void = () => undefined;
    const stuck: BrowserProvider = {
      get: () =>
        new Promise((_resolve, reject) => {
          release = () => reject(new FlawDotError("INTERNAL", "Could not start Chromium."));
        }),
      close: () => Promise.resolve(),
    };
    const first = compose({ home, browser: stuck }).createKernel("mcp");
    const second = compose({ home, browser: brokenBrowser() }).createKernel("web");

    const handle = first.analyze(plan);
    await vi.waitFor(async () => {
      expect((await second.report(handle.runId)).run).toMatchObject({
        status: "running",
        liveness: "alive",
      });
    });

    expect(await second.cancelRun(handle.runId)).toBe("requested");
    // The first start looks for the request every second. Its capture ends after that, and the run is cancelled, not
    // partial: it was told to stop, and did not just fail.
    await new Promise((resolve) => setTimeout(resolve, 1_800));
    release();
    await handle.done;

    expect((await second.report(handle.runId)).run.status).toBe("cancelled");
    expect(await second.cancelRun(handle.runId)).toBe("finished");
  });
});
