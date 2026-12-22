import { afterAll, beforeAll, expect, vi } from "vitest";
import type { Page } from "playwright-core";
import { DEFAULT_VIEWPORTS, type Box, type Capture, type Viewport } from "@flawdot/core-model";
import { createChromiumProvider, createUrlCapture, type BrowserProvider } from "../../src/index.js";
import { startFixtureServer, type FixtureServer } from "./fixture-server.js";
import { FIXED_NOW, context, fixedClock, idleSignal, target, tempArtifacts } from "./fakes.js";

export const desktop = DEFAULT_VIEWPORTS.desktop;
export const sharpDesktop: Viewport = { ...desktop, deviceScaleFactor: 2 };
export { FIXED_NOW };

export const boxOf = (capture: Capture, selector: string): Box => {
  const found = capture.elements.find((element) => element.selector === selector);
  if (found === undefined) throw new Error(`No element with the selector ${selector}`);
  return found.box;
};

export function expectBox(actual: Box, expected: Box, tolerance = 1): void {
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(
      Math.abs(actual[key] - expected[key]),
      `${key} of ${JSON.stringify(actual)}`,
    ).toBeLessThanOrEqual(tolerance);
  }
}

/**
 * A real Chromium, a server for the fixture pages and a store of files, started once for the tests of a file and
 * stopped when they end. The tests of `capture.browser` are split in several files that share this set-up, so that
 * Vitest runs them at the same time.
 */
export function useCaptureKit() {
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 });
  let server: FixtureServer | undefined;
  let provider: BrowserProvider | undefined;
  const artifacts = tempArtifacts();

  beforeAll(async () => {
    server = await startFixtureServer();
    provider = createChromiumProvider();
  });

  afterAll(async () => {
    await provider?.close();
    await server?.close();
    artifacts.dispose();
  });

  const running = () => {
    if (server === undefined || provider === undefined) throw new Error("The kit is not started");
    return { server, provider };
  };

  const urlCapture = (): ReturnType<typeof createUrlCapture> =>
    createUrlCapture({ browser: running().provider, artifacts, clock: fixedClock });

  function take(path: string, options: { viewport?: Viewport; maxElements?: number } = {}) {
    return urlCapture().capture(
      target(`${running().server.origin}${path}`),
      options.viewport ?? desktop,
      context(options.maxElements),
      idleSignal,
    );
  }

  /** Captures a page and, while its browser page is still open, runs `inspect` on it. */
  async function takeAndInspect<T>(
    path: string,
    inspect: (page: Page, capture: Capture) => Promise<T>,
    maxElements?: number,
  ): Promise<{ capture: Capture; result: T }> {
    let result: T | undefined;
    const capture = await urlCapture().capture(
      target(`${running().server.origin}${path}`),
      desktop,
      context(maxElements),
      idleSignal,
      async (live, finished) => {
        result = await inspect(live.page as Page, finished);
      },
    );
    return { capture, result: result as T };
  }

  // `server` and `provider` exist only after `beforeAll`, but a test file wants one name for each at the top of the
  // file. These stand-ins pass every read to the real ones, and fail with a clear message if used before the start.
  const standIn = <T extends object>(of: () => T): T =>
    new Proxy({} as T, {
      get(_target, key) {
        const real = of();
        const value: unknown = Reflect.get(real, key);
        return typeof value === "function" ? value.bind(real) : value;
      },
    });

  return {
    artifacts,
    urlCapture,
    take,
    takeAndInspect,
    server: standIn(() => running().server),
    provider: standIn(() => running().provider),
  };
}
