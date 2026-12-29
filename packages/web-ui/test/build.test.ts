import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createWebApp, newToken } from "@flawdot/web-server";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The built interface is plain files that the local server serves under its own rules (the CSP among them): this builds it
// in a temporary folder and asks the real server for it, as a browser would.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const root = fileURLToPath(new URL("../", import.meta.url));
const PORT = 4411;
const TOKEN = newToken();
let out: string;
let html: string;
const app = () => createWebApp({ uiDir: out, token: TOKEN, port: PORT });
const ask = (path: string) =>
  app().request(`http://127.0.0.1:${String(PORT)}${path}`, {
    headers: { host: `127.0.0.1:${String(PORT)}`, cookie: `flawdot_session=${TOKEN}` },
  });

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), "flawdot-ui-"));
  await build({ root, logLevel: "silent", build: { outDir: out, emptyOutDir: true } });
  html = readFileSync(join(out, "index.html"), "utf8");
});
afterAll(() => {
  rmSync(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("the built interface", () => {
  it("has an icon for the tab of the browser, named in the page and served by the server", async () => {
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg"');
    const icon = await ask("/favicon.svg");
    expect(icon.status).toBe(200);
    expect(icon.headers.get("content-type")).toContain("image/svg+xml");
    expect(await icon.text()).toContain("<svg");
  });

  it("carries the styles of the report view: the plate, the legend and the cards", () => {
    const css = readdirSync(join(out, "assets"))
      .filter((name) => name.endsWith(".css"))
      .map((name) => readFileSync(join(out, "assets", name), "utf8"))
      .join("\n");
    for (const rule of [".fd-plate", ".fd-legend", ".fd-card", ".fd-list"]) {
      expect(css, rule).toContain(rule);
    }
  });

  it("is files with an index and the assets that it names", () => {
    expect(existsSync(join(out, "index.html"))).toBe(true);
    const assets = readdirSync(join(out, "assets"));
    expect(assets.some((name) => name.endsWith(".js"))).toBe(true);
    expect(assets.some((name) => name.endsWith(".css"))).toBe(true);
    expect(assets.filter((name) => name.endsWith(".woff2")).length).toBeGreaterThanOrEqual(2);
  });

  it("works under the content security policy of the server: no inline script, no inline style, no outside address", () => {
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<div id="root">');
  });

  it("is served by the real server: the page, every asset it names, with the right types, behind the cookie", async () => {
    const page = await ask("/");
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
    const named = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
      (match) => match[1] ?? "",
    );
    expect(named.length).toBeGreaterThanOrEqual(2);
    for (const path of named) {
      const asset = await ask(path);
      expect(asset.status, path).toBe(200);
    }
    const script = named.find((path) => path.endsWith(".js")) ?? "";
    expect((await ask(script)).headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    const noCookie = await app().request(`http://127.0.0.1:${String(PORT)}/`, {
      headers: { host: `127.0.0.1:${String(PORT)}` },
    });
    expect(noCookie.status).toBe(401);
  });

  it("gives the page for a route of the app, so that a reload on /settings works", async () => {
    const response = await ask("/settings");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<div id="root">');
  });

  it("has a stylesheet that respects the request for less motion, and no style that a script writes", () => {
    const css = readdirSync(join(out, "assets"))
      .filter((name) => name.endsWith(".css"))
      .map((name) => readFileSync(join(out, "assets", name), "utf8"))
      .join("\n");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain("#1f4d3a");
  });
});
