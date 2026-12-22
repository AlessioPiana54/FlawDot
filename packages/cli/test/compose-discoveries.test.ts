import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserProvider } from "@flawdot/capture";
import { composeCore as build, type CoreGraph } from "../src/compose-core.js";

// The home folder holds the pages that a discovery found, and a core started later on the same home reads them. As the
// other tests of the composition, these open a database and may start `icacls`, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let home: string;
const opened: CoreGraph[] = [];
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "flawdot-discoveries-"));
});
afterEach(async () => {
  for (const core of opened.splice(0)) await core.close();
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

// The browser of these tests is never asked for.
const browser: BrowserProvider = {
  get: () => Promise.reject(new Error("no browser here")),
  close: () => Promise.resolve(),
};
const compose = (): CoreGraph => {
  const core = build({ home, browser });
  opened.push(core);
  return core;
};

const PAGES = [
  { url: "http://shop.example/", templateKey: "/", templateSize: 1 },
  { url: "http://shop.example/products/shoes", templateKey: "/products/:slug", templateSize: 12 },
];

describe("the pages of a discovery in the home folder", () => {
  it("are kept in a folder of their own, and a core started later on the same home reads them", async () => {
    const first = compose();
    await first.discoveries.save("http://shop.example", PAGES);
    await first.close();
    opened.length = 0;

    expect(existsSync(join(home, "discoveries"))).toBe(true);
    expect(readdirSync(join(home, "discoveries")).filter((name) => name.endsWith(".json"))).toEqual(
      ["project-shop.example.json"],
    );

    const second = compose();
    expect(await second.discoveries.load("http://shop.example")).toEqual(PAGES);
  });

  it("are not kept for a home that has none, and nothing is made until a site is saved", async () => {
    const core = compose();
    expect(await core.discoveries.load("http://shop.example")).toBeUndefined();
    expect(existsSync(join(home, "discoveries"))).toBe(false);
  });
});
