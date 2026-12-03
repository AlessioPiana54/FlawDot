import { readdirSync, readFileSync } from "node:fs";
import { sampleTiledCapture } from "@flawdot/test-support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiAnalyzers } from "../src/analyzers.js";

// N1 of docs/CONSTRAINTS.md, and the rule of the SPEC: an analyzer never asks the AI, a fulfiller does. The words
// below are put together from pieces so that this file does not hold them (scripts/floor-guard.mjs flags the host).
const API_HOST = ["api", "anthropic", "com"].join(".");
const SDK = ["@anthropic-ai", "sdk"].join("/");
const KEY_START = ["sk", "ant", ""].join("-");

const src = new URL("../src/", import.meta.url);
const sourceFiles = readdirSync(src).filter((name) => name.endsWith(".ts"));

describe("N1: an AI analyzer never reaches the network", () => {
  const fetches = vi.fn();
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = ((...args: unknown[]) => {
      fetches(...args);
      throw new Error("The tests must not use the network");
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    fetches.mockReset();
  });

  it("builds its requests and merges the tiles without a call to fetch", () => {
    const capture = sampleTiledCapture();

    for (const analyzer of aiAnalyzers) {
      analyzer.buildRequests(capture, "en");
      analyzer.mergeTileDrafts([[], []]);
    }

    expect(fetches).not.toHaveBeenCalled();
  });

  it.each(sourceFiles)("has no host, SDK, key or call to fetch in %s", (name) => {
    const text = readFileSync(new URL(name, src), "utf8");

    expect(text).not.toContain(API_HOST);
    expect(text).not.toContain(SDK);
    expect(text).not.toContain(KEY_START);
    expect(text).not.toMatch(/\bfetch\s*\(/);
    expect(text).not.toMatch(/from "node:(https?|net|dns)"/);
  });

  it("depends on core-model and on nothing else", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as {
      dependencies: Record<string, string>;
    };

    expect(Object.keys(manifest.dependencies)).toEqual(["@flawdot/core-model"]);
  });
});
