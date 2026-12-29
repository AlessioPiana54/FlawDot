import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";
import { defaultSettings, type SecretStore } from "@flawdot/core-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { composeWeb, probeWithAnthropic } from "../src/compose-web.js";
import type { CoreGraph } from "../src/compose-core.js";
import { main } from "../src/main.js";
import { fakeIo, type FakeIo } from "./support/io.js";

const FAKE_KEY = ["fake", "value", "for", "this", "test"].join("-");
const FAKE_REFUSED = ["fake", "refused", "value"].join("-");
let folder: string;
let uiDir: string;
let fake: FakeIo;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "flawdot-web-cli-"));
  uiDir = join(folder, "ui");
  mkdirSync(uiDir);
  writeFileSync(join(uiDir, "index.html"), "<!doctype html><title>FlawDot</title>");
  fake = fakeIo();
});
afterEach(() => {
  fake.cleanup();
  rmSync(folder, { recursive: true, force: true });
});

function core() {
  const closed: string[] = [];
  const kernels: { entry: string; ai: unknown }[] = [];
  const graph = {
    settings: { get: () => Promise.resolve(defaultSettings()) },
    discoveries: { save: () => Promise.resolve(), load: () => Promise.resolve(undefined) },
    artifacts: { pathFor: () => "" },
    exporters: {
      png: { id: "png", export: () => Promise.resolve({ files: [] }) },
      pdf: { id: "pdf", export: () => Promise.resolve({ files: [] }) },
      markdown: { id: "markdown", export: () => Promise.resolve({ files: [] }) },
    },
    createKernel: (entry: string, options?: { ai?: unknown }) => {
      kernels.push({ entry, ai: options?.ai });
      return {
        settings: { get: () => Promise.resolve(defaultSettings()), update: vi.fn() },
        projects: () => Promise.resolve([]),
      };
    },
    close: () => {
      closed.push("core");
      return Promise.resolve();
    },
  } as unknown as CoreGraph;
  return { graph, closed, kernels };
}

const get = (port: number, path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; headers: Record<string, unknown>; body: string }>(
    (resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port,
          path,
          headers: { host: `127.0.0.1:${String(port)}`, ...headers },
        },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => (body += chunk));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
        },
      );
      req.on("error", reject);
      req.end();
    },
  );

const addressOf = (text: string) => /http:\/\/127\.0\.0\.1:(\d+)\/\?t=([\w-]+)/.exec(text);

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 1500 && !check(); i += 1)
    await new Promise((resolve) => setTimeout(resolve, 10));
  expect(check()).toBe(true);
}

describe("flawdot (the web app)", () => {
  it("starts the server, prints the address with the token, opens it, and stops on Ctrl+C with the exit code 0", async () => {
    const c = core();
    const running = main(["--port", "46300"], fake.io, "1.2.3", {
      uiDir,
      composeCore: () => c.graph,
      chromiumInstalled: () => Promise.resolve(true),
    });
    await until(() => addressOf(fake.written()) !== null);
    const [, port, token] = addressOf(fake.written()) ?? [];
    expect(Number(port)).toBeGreaterThanOrEqual(46300);
    // The browser is given a file that sends it to the address, never the address with the token.
    expect(fake.opened).toHaveLength(1);
    expect(fake.opened[0]).toMatch(/^file:\/\/\//);
    expect(fake.opened[0]).not.toContain(String(token));
    const launchFile = join(fake.home, "flawdot", "launch", "open-flawdot.html");
    expect(readFileSync(launchFile, "utf8")).toContain(
      `http://127.0.0.1:${String(port)}/?t=${String(token)}`,
    );
    expect(c.kernels.map((kernel) => kernel.entry)).toEqual(["web"]);

    const through = await get(Number(port), `/?t=${String(token)}`);
    expect(through.status).toBe(303);
    expect(String(through.headers["set-cookie"])).toContain("flawdot_session=");
    expect(through.headers["location"]).toBe("/");
    expect((await get(Number(port), "/")).status).toBe(401);

    fake.signal();
    expect(await running).toBe(0);
    expect(c.closed).toEqual(["core"]);
    expect(existsSync(launchFile)).toBe(false);
    await expect(get(Number(port), "/")).rejects.toBeDefined();
    expect(fake.listeners()).toBe(0);
  }, 30_000);

  it("does not open the browser with --no-open, and says nothing of the token on stderr", async () => {
    const c = core();
    const running = main(["--no-open", "--port", "46330"], fake.io, "1.2.3", {
      uiDir,
      composeCore: () => c.graph,
      chromiumInstalled: () => Promise.resolve(true),
    });
    await until(() => addressOf(fake.written()) !== null);
    expect(fake.opened).toEqual([]);
    const token = addressOf(fake.written())?.[2] ?? "";
    expect(fake.errors.join("")).not.toContain(token);
    fake.signal();
    expect(await running).toBe(0);
  });

  it("says how to install Chromium when it is missing, and starts nothing", async () => {
    const c = core();
    const code = await main([], fake.io, "1.2.3", {
      uiDir,
      composeCore: () => c.graph,
      chromiumInstalled: () => Promise.resolve(false),
    });
    expect(code).toBe(1);
    expect(fake.errors.join("")).toContain("npx playwright-core install chromium");
    expect(fake.written()).toBe("");
    expect(c.kernels).toEqual([]);
  });

  it.each(["0", "65536", "abc", "-1", "4317.5", "080"])("refuses the port %j", async (port) => {
    const c = core();
    const code = await main([`--port=${port}`], fake.io, "1.2.3", {
      uiDir,
      composeCore: () => c.graph,
      chromiumInstalled: () => Promise.resolve(true),
    });
    expect(code).toBe(1);
    expect(fake.errors.join("")).toContain("The port must be a number from 1 to 65535");
    expect(c.kernels).toEqual([]);
  });

  it("closes the core and says what happened when the server cannot start", async () => {
    const c = core();
    const taken = await import("node:net").then(
      ({ createServer }) =>
        new Promise<import("node:net").Server>((resolve) => {
          const server = createServer();
          server.listen(65535, "127.0.0.1", () => resolve(server));
        }),
    );
    try {
      const code = await main(["--port", "65535"], fake.io, "1.2.3", {
        uiDir,
        composeCore: () => c.graph,
        chromiumInstalled: () => Promise.resolve(true),
      });
      expect(code).toBe(1);
      expect(fake.errors.join("")).toContain("could not start its server");
      expect(c.closed).toEqual(["core"]);
    } finally {
      await new Promise<void>((resolve) => taken.close(() => resolve()));
    }
  });
});

describe("the web composition", () => {
  function secrets(initial: string | null = null): SecretStore & { value: () => string | null } {
    let key = initial;
    return {
      getApiKey: () => Promise.resolve(key),
      setApiKey: (next) => {
        key = next;
        return Promise.resolve();
      },
      clearApiKey: () => {
        key = null;
        return Promise.resolve();
      },
      value: () => key,
    };
  }

  async function started(options: { store: SecretStore; verdict?: "valid" | "rejected" }) {
    const c = core();
    const server = composeWeb(c.graph, {
      version: "7.7.7",
      home: folder,
      uiDir,
      log: () => undefined,
      port: 46350,
      secrets: options.store,
      probeKey: () => Promise.resolve(options.verdict ?? "valid"),
      browserInstalled: () => Promise.resolve(true),
    });
    const { port, url, pageSecret } = await server.start();
    const token = /t=([\w-]+)/.exec(url)?.[1] ?? "";
    const cookie = `flawdot_session=${token}`;
    // The second secret is not in the link nor in any file: the page takes it from the fragment and sends it back.
    const call = (method: string, path: string, body?: unknown) =>
      new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = request(
          {
            host: "127.0.0.1",
            port,
            path,
            method,
            headers: {
              host: `127.0.0.1:${String(port)}`,
              cookie,
              "x-flawdot-page": pageSecret,
              origin: `http://127.0.0.1:${String(port)}`,
              ...(body === undefined ? {} : { "content-type": "application/json" }),
            },
          },
          (res) => {
            let text = "";
            res.setEncoding("utf8");
            res.on("data", (chunk: string) => (text += chunk));
            res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
          },
        );
        req.on("error", reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    return { server, call, kernels: c.kernels };
  }

  it("does not name a place for a key store that was given to it", async () => {
    const { server, call } = await started({ store: secrets() });
    try {
      expect(JSON.parse((await call("GET", "/api/status")).body)).not.toHaveProperty("keyBackend");
    } finally {
      await server.stop();
    }
  });

  it("keeps a key that the service accepts, says that it is there, and never says what it is", async () => {
    const store = secrets();
    const { server, call } = await started({ store });
    try {
      expect(JSON.parse((await call("GET", "/api/status")).body)).toMatchObject({
        hasKey: false,
        version: "7.7.7",
      });
      const put = await call("PUT", "/api/key", { apiKey: FAKE_KEY });
      expect(JSON.parse(put.body)).toEqual({ status: "valid" });
      expect(put.body).not.toContain(FAKE_KEY);
      expect(store.value()).toBe(FAKE_KEY);
      const status = await call("GET", "/api/status");
      expect(JSON.parse(status.body)).toMatchObject({ hasKey: true });
      expect(status.body).not.toContain(FAKE_KEY);
      await call("DELETE", "/api/key");
      expect(store.value()).toBeNull();
    } finally {
      await server.stop();
    }
  });

  it("keeps nothing when the service refuses the key", async () => {
    const store = secrets();
    const { server, call } = await started({ store, verdict: "rejected" });
    try {
      const put = await call("PUT", "/api/key", { apiKey: FAKE_REFUSED });
      expect(JSON.parse(put.body)).toEqual({ status: "rejected" });
      expect(store.value()).toBeNull();
    } finally {
      await server.stop();
    }
  });

  it("makes the kernel for the web, with nobody answering the AI of a plan without a key, and the key read when it is asked", async () => {
    const store = secrets();
    const { server, kernels } = await started({ store });
    try {
      const ai = kernels[0]?.ai as (mode: unknown) => {
        mode: string;
        fulfill: (r: unknown, s: unknown) => Promise<unknown>;
      };
      expect(ai({ kind: "none" }).mode).toBe("none");
      const byok = ai({ kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" });
      expect(byok.mode).toBe("byok");
      await expect(byok.fulfill({}, { aborted: false })).rejects.toMatchObject({
        code: "AI_AUTH",
        retryable: false,
      });
    } finally {
      await server.stop();
    }
  });
});

describe("when something does not close", () => {
  it("says what could not be closed and ends with 1, after closing the rest", async () => {
    const c = core();
    (c.graph as { close: () => Promise<void> }).close = () => Promise.reject(new Error("db busy"));
    const running = main(["--no-open", "--port", "46380"], fake.io, "1.2.3", {
      uiDir,
      composeCore: () => c.graph,
      chromiumInstalled: () => Promise.resolve(true),
    });
    await until(() => addressOf(fake.written()) !== null);
    fake.signal();
    expect(await running).toBe(1);
    expect(fake.errors.join("")).toContain("could not close the browser and the database: db busy");
  });

  it("says that the browser could not be opened, and goes on with the address in the terminal", async () => {
    const c = core();
    const blocked = join(folder, "not-a-folder");
    writeFileSync(blocked, "x");
    const stuck = fakeIo({ env: { FLAWDOT_HOME: blocked } });
    const running = main(["--port", "46390"], stuck.io, "1.2.3", {
      uiDir,
      composeCore: () => c.graph,
      chromiumInstalled: () => Promise.resolve(true),
    });
    await until(() => addressOf(stuck.written()) !== null);
    expect(stuck.opened).toEqual([]);
    expect(stuck.errors.join("")).toContain("could not open the browser");
    stuck.signal();
    expect(await running).toBe(0);
    stuck.cleanup();
  });
});

describe("the test of a key", () => {
  const answer = (status: number, body: unknown) =>
    (() =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      )) as unknown as typeof fetch;
  const VALUE = ["a", "value", "for", "the", "tests"].join("-");

  it("says valid for a key that the service counts with, and rejected for one that it refuses", async () => {
    const baseURL = "http://fake.invalid";
    expect(
      await probeWithAnthropic(VALUE, { fetch: answer(200, { input_tokens: 5 }), baseURL }),
    ).toBe("valid");
    const refused = answer(401, {
      type: "error",
      error: { type: "authentication_error", message: "no" },
    });
    expect(await probeWithAnthropic(VALUE, { fetch: refused, baseURL })).toBe("rejected");
  });

  it("does not take a service that is down for a key that is wrong: the failure is passed on", async () => {
    const down = (() => Promise.reject(new TypeError("fetch failed"))) as unknown as typeof fetch;
    await expect(
      probeWithAnthropic(VALUE, { fetch: down, baseURL: "http://fake.invalid" }),
    ).rejects.toMatchObject({
      code: "INTERNAL",
      retryable: true,
    });
  });
});
