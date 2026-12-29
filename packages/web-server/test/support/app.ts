import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FlawDotError } from "@flawdot/core-model";
import { Hono } from "hono";
import { createWebApp, newToken } from "../../src/index.js";

export const PORT = 4400;
export const ORIGIN = `http://127.0.0.1:${String(PORT)}`;
export const TOKEN = newToken();
export const PAGE_SECRET = newToken();

/** An interface on disk (the folder is the one of a real build), a file outside it that must never be read, and the app. */
export interface Harness {
  readonly dir: string;
  readonly uiDir: string;
  readonly secretFile: string;
  readonly logs: string[];
  readonly app: Hono;
  /** A request of the browser that already has the cookie. */
  ask(path: string, init?: RequestInit): Promise<Response>;
  cleanup(): Promise<void>;
}

/** The routes of `/api` that the tests of the guards use; the real ones are in the next task. */
function testApi(): Hono {
  const api = new Hono();
  api.get("/ping", (c) => c.json({ pong: true }));
  api.post("/echo", async (c) => c.json({ got: (await c.req.text()).length }));
  api.put("/change", (c) => c.json({ changed: true }));
  api.get("/flawdot-error", () => {
    throw new FlawDotError("LOGIN_REQUIRED", "The page needs a login.", { retryable: false });
  });
  api.get("/kernel-failure", () => {
    throw new FlawDotError("INTERNAL", "The database could not be opened.", { retryable: true });
  });
  api.get("/rate-limit", () => {
    throw new FlawDotError("AI_RATE_LIMIT", "Busy.", { retryable: true });
  });
  api.get("/unexpected", () => {
    throw new Error("C:\\Users\\someone\\secret\\key-sk-12345 exploded");
  });
  return api;
}

export async function makeHarness(api?: Hono): Promise<Harness> {
  const dir = await mkdtemp(join(tmpdir(), "flawdot-web-"));
  const uiDir = join(dir, "ui");
  await mkdir(join(uiDir, "assets"), { recursive: true });
  await writeFile(join(uiDir, "index.html"), "<!doctype html><title>FlawDot</title>");
  await writeFile(join(uiDir, "assets", "app.js"), "console.log(1)");
  await writeFile(join(uiDir, "assets", "style.css"), "body{}");
  await writeFile(join(uiDir, "assets", "mystery.xyz"), "bytes");
  await writeFile(join(uiDir, ".env"), "SECRET=1");
  const secretFile = join(dir, "outside.txt");
  await writeFile(secretFile, "NOT FOR THE BROWSER");
  const logs: string[] = [];
  const app = createWebApp({
    uiDir,
    token: TOKEN,
    pageSecret: PAGE_SECRET,
    port: PORT,
    api: api ?? testApi(),
    log: (line) => logs.push(line),
  });
  return {
    dir,
    uiDir,
    secretFile,
    logs,
    app,
    ask: (path, init = {}) => {
      const headers = new Headers(init.headers);
      if (!headers.has("cookie")) headers.set("cookie", `flawdot_session=${TOKEN}`);
      if (!headers.has("x-flawdot-page")) headers.set("x-flawdot-page", PAGE_SECRET);
      if (!headers.has("host")) headers.set("host", `127.0.0.1:${String(PORT)}`);
      const method = (init.method ?? "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD" && !headers.has("origin")) {
        headers.set("origin", ORIGIN);
      }
      return Promise.resolve(app.request(`${ORIGIN}${path}`, { ...init, headers }));
    },
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}
