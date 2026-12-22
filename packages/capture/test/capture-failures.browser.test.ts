import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createChromiumProvider, createUrlCapture, type BrowserProvider } from "../src/index.js";
import { HANG_PATH, closedPort } from "./support/fixture-server.js";
import { colorName, colorsAt } from "./support/pixels.js";
import { context, fixedClock, idleSignal, rejectionOf, target } from "./support/fakes.js";
import { boxOf, desktop, sharpDesktop, useCaptureKit } from "./support/capture-kit.js";

// Part of the tests that drive a real Chromium against the pages in test/fixtures/site (see support/capture-kit.ts).
// Every box in those pages is written in pixels, so what is expected does not depend on fonts or on the system.
const kit = useCaptureKit();
const { artifacts, urlCapture, take, server, provider } = kit;
// The tests of the provider start a Chromium of their own, and on a machine that is busy that takes tens of seconds.
vi.setConfig({ testTimeout: 90_000 });

describe("when the capture fails", () => {
  const openContexts = async (): Promise<number> => (await provider.get()).contexts().length;

  it("says UNREACHABLE for a site that is not there, and may be tried again", async () => {
    const refused = await rejectionOf(
      urlCapture().capture(
        target(`http://127.0.0.1:${String(await closedPort())}/`),
        desktop,
        context(),
        idleSignal,
      ),
    );
    expect(refused).toMatchObject({ code: "UNREACHABLE", retryable: true });
    expect(await openContexts()).toBe(0);
  });

  it("says TIMEOUT when the page does not answer in time", async () => {
    const slow = createUrlCapture({
      browser: provider,
      artifacts,
      clock: fixedClock,
      navigationTimeoutMs: 300,
    });
    await expect(
      slow.capture(target(`${server.origin}${HANG_PATH}`), desktop, context(), idleSignal),
    ).rejects.toMatchObject({ code: "TIMEOUT", retryable: true });
    expect(await openContexts()).toBe(0);
  });

  it("says CANCELLED, without opening a browser, when the signal was already aborted", async () => {
    let asked = 0;
    const counting: BrowserProvider = {
      get: () => {
        asked += 1;
        return provider.get();
      },
      close: () => provider.close(),
    };
    const controller = new AbortController();
    controller.abort();
    await expect(
      createUrlCapture({ browser: counting, artifacts, clock: fixedClock }).capture(
        target(`${server.origin}/landing.html`),
        desktop,
        context(),
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: "CANCELLED", retryable: false });
    expect(asked).toBe(0);
  });

  it("says CANCELLED when the signal is aborted while the page loads, and closes what it opened", async () => {
    const controller = new AbortController();
    // The cancel starts from what the page does, not from a guess of time: it comes when the server has the request.
    void vi
      .waitFor(() => expect(server.requests.some((r) => r.url === HANG_PATH)).toBe(true), {
        timeout: 10_000,
      })
      .then(() => controller.abort());
    await expect(
      urlCapture().capture(
        target(`${server.origin}${HANG_PATH}`),
        desktop,
        context(),
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: "CANCELLED" });
    expect(await openContexts()).toBe(0);
  });

  it("says CANCELLED when the signal is aborted while the browser is still starting, and never loads the page", async () => {
    const slowStart: BrowserProvider = {
      get: async () => {
        await new Promise((done) => setTimeout(done, 400));
        return provider.get();
      },
      close: () => provider.close(),
    };
    const before = server.requests.length;
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    await expect(
      createUrlCapture({ browser: slowStart, artifacts, clock: fixedClock }).capture(
        target(`${server.origin}/landing.html`),
        desktop,
        context(),
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: "CANCELLED" });
    expect(server.requests.length).toBe(before); // the page was never asked for
    expect(await openContexts()).toBe(0);
  });

  it("says TIMEOUT for a page whose script never gives the browser back, instead of waiting for ever", async () => {
    const impatient = createUrlCapture({
      browser: provider,
      artifacts,
      clock: fixedClock,
      navigationTimeoutMs: 700,
    });
    const started = Date.now();
    await expect(
      impatient.capture(target(`${server.origin}/busy.html`), desktop, context(), idleSignal),
    ).rejects.toMatchObject({ code: "TIMEOUT", retryable: true });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(await openContexts()).toBe(0);
  });

  it("says TIMEOUT when the whole capture runs out of time, although no single wait on the page did", async () => {
    // Each wait on the page could take 30 s here: only the limit of the whole capture can end it sooner.
    const bounded = createUrlCapture({
      browser: provider,
      artifacts,
      clock: fixedClock,
      navigationTimeoutMs: 30_000,
      captureTimeoutMs: 1500,
    });
    const started = Date.now();
    const error = await rejectionOf(
      bounded.capture(target(`${server.origin}/busy.html`), desktop, context(), idleSignal),
    );
    expect(error).toMatchObject({ code: "TIMEOUT", retryable: true });
    expect((error as Error).message).toContain(server.origin);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(await openContexts()).toBe(0);
  });

  it("does not put a query string in the message of an error", async () => {
    const error = await rejectionOf(
      urlCapture().capture(
        target(`http://127.0.0.1:${String(await closedPort())}/page?token=SECRET123`),
        desktop,
        context(),
        idleSignal,
      ),
    );
    expect(error).toMatchObject({ code: "UNREACHABLE" });
    expect(String((error as Error).message)).not.toContain("SECRET123");
  });
});

describe("the browser provider", () => {
  it("gives one browser to everyone who asks, and can be closed twice", async () => {
    const own = createChromiumProvider();
    const [first, second] = await Promise.all([own.get(), own.get()]);
    expect(first).toBe(second);
    await own.close();
    await own.close();
    expect(first.isConnected()).toBe(false);
  });

  it("starts a new browser when asked again after it was closed", async () => {
    const own = createChromiumProvider();
    const first = await own.get();
    await own.close();
    const second = await own.get();
    expect(second).not.toBe(first);
    expect(second.isConnected()).toBe(true);
    await own.close();
  });

  it("starts one new browser, not two, when several callers find it has died", async () => {
    const own = createChromiumProvider();
    const dead = await own.get();
    await dead.close(); // the browser goes away behind the provider's back
    const [a, b, c] = await Promise.all([own.get(), own.get(), own.get()]);
    expect(a).not.toBe(dead);
    expect(a.isConnected()).toBe(true);
    expect(b).toBe(a);
    expect(c).toBe(a);
    await own.close();
    expect(a.isConnected()).toBe(false);
  });

  it("can be closed before it ever opened a browser", async () => {
    await expect(createChromiumProvider().close()).resolves.toBeUndefined();
  });

  it("explains how to install Chromium when it is missing", async () => {
    const missing = createChromiumProvider({ executablePath: join(artifacts.root, "no-chromium") });
    await expect(missing.get()).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(missing.get()).rejects.toThrow(/Chromium/);
  });

  it("can be closed after a launch that failed, and the launch can be tried again", async () => {
    const missing = createChromiumProvider({ executablePath: join(artifacts.root, "no-chromium") });
    await expect(missing.get()).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(missing.close()).resolves.toBeUndefined();
    await expect(missing.get()).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("the screenshot and the boxes agree", () => {
  // A circle is drawn on the screenshot from a box, so the picture must show the element where its box says.
  // Colours are compared by name (see colorName): the exact value depends on the screen profile of the system.

  it.each([
    ["on a normal screen", desktop],
    ["on a sharper screen", sharpDesktop],
  ])("shows each element inside its box, and not just outside it, %s", async (_why, viewport) => {
    const capture = await take("/fixed-bottom.html", { viewport });
    const scale = viewport.deviceScaleFactor;
    const checks: [string, string][] = [
      ["#cta", "green"],
      ["#vh", "blue"],
      ["#bar", "red"],
    ];
    const probes = checks.flatMap(([selector]) => {
      const { x, y, width, height } = boxOf(capture, selector);
      return [
        { x: (x + width / 2) * scale, y: (y + height / 2) * scale }, // the middle of the box
        { x: (x + 3) * scale, y: (y + 3) * scale }, // just inside the top-left corner
        { x: (x + width - 3) * scale, y: (y + height - 3) * scale }, // just inside the bottom-right corner
        { x: Math.max(0, x - 6) * scale, y: Math.max(0, y - 6) * scale }, // just outside the top-left corner
      ];
    });
    const colors = (await colorsAt(await provider.get(), capture.screenshot.path, probes)).map(
      colorName,
    );
    checks.forEach(([selector, expected], index) => {
      const [middle, topLeft, bottomRight, outside] = colors.slice(index * 4, index * 4 + 4);
      expect([selector, middle, topLeft, bottomRight]).toEqual([
        selector,
        expected,
        expected,
        expected,
      ]);
      expect([selector, outside]).toEqual([selector, "white"]);
    });
  });
});
