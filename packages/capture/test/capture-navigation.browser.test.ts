import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_VIEWPORTS, FlawDotError } from "@flawdot/core-model";
import { createUrlCapture } from "../src/index.js";
import { pngSize } from "../src/png.js";
import {
  DOWNLOAD_PATH,
  HANG_PATH,
  JSON_PATH,
  PDF_PATH,
  redirectPath,
  statusPath,
} from "./support/fixture-server.js";
import { useBrowserHarness } from "./support/harness.js";
import { context, fixedClock, idleSignal, rejectionOf, target } from "./support/fakes.js";

// Where a navigation ends: a login page, an answer that is not a page, a redirect, and the picture of a page that
// holds the browser up.
const harness = useBrowserHarness();

const openContexts = async (): Promise<number> => (await harness.provider.get()).contexts().length;

describe("a page that asks for a login", () => {
  it("says LOGIN_REQUIRED for a redirect to a login path, and closes what it opened", async () => {
    const error = await rejectionOf(harness.take(redirectPath("/login.html")));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED", retryable: false });
    expect(await openContexts()).toBe(0);
  });

  it("says LOGIN_REQUIRED for a redirect to a page that has a password field, whatever its path", async () => {
    const error = await rejectionOf(harness.take(redirectPath("/gate.html")));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
  });

  it.each([401, 403])("says LOGIN_REQUIRED for a %i, with no redirect", async (code) => {
    const error = await rejectionOf(harness.take(statusPath(code)));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
  });

  it("does not put the path or the query string of the page in the message", async () => {
    const error = await rejectionOf(harness.take(redirectPath("/login.html", "token=SECRET123")));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect((error as Error).message).toContain(harness.server.origin);
    expect((error as Error).message).not.toContain("SECRET123");
    expect((error as Error).message).not.toContain("__redirect");
  });

  it("captures a login page that was asked for directly: it may be the page to analyze", async () => {
    const capture = await harness.take("/login.html");
    expect(capture.title).toBe("Login");
    expect(capture.finalUrl).toBeUndefined();
  });

  it.each(["/hidden-gate.html", "/invisible-gate.html"])(
    "captures %s, whose one password field is there but nobody can see it (display: none, visibility: hidden)",
    async (path) => {
      const capture = await harness.take(redirectPath(path));
      expect(capture.title).toBe("Home");
      expect(capture.finalUrl).toBe(`${harness.server.origin}${path}`);
    },
  );

  it("captures a sign-up form, which has two password fields, that a redirect led to", async () => {
    const capture = await harness.take(redirectPath("/signup.html"));
    expect(capture.title).toBe("Create an account");
    expect(capture.finalUrl).toBe(`${harness.server.origin}/signup.html`);
  });

  it("says, for a 403, that the site refused, not only that a login is needed", async () => {
    const error = await rejectionOf(harness.take(statusPath(403)));
    expect((error as Error).message).toContain("403");
    expect((error as Error).message).toContain("blocks automated visits");
  });
});

describe("a single-page app that moves the visitor after it has loaded", () => {
  it("says LOGIN_REQUIRED when its router goes to a login route", async () => {
    const error = await rejectionOf(harness.take("/spa-login.html"));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect(await openContexts()).toBe(0);
  });

  it("says LOGIN_REQUIRED when it goes to another route and shows a login form", async () => {
    const error = await rejectionOf(harness.take("/spa-gate.html"));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
  });

  it("captures it when it goes to another route that is not a login, and records where it ended", async () => {
    const capture = await harness.take("/spa-moved.html");
    expect(capture.finalUrl).toBe(`${harness.server.origin}/dashboard`);
    expect(capture.page.url).toBe(`${harness.server.origin}/spa-moved.html`);
  });

  it("captures it when all it adds to the address is the language", async () => {
    const capture = await harness.take("/spa-locale.html");
    expect(capture.finalUrl).toBe(`${harness.server.origin}/en/`);
  });
});

describe("a login that shows up over the page, without the address changing", () => {
  it.each([
    ["a <dialog> opened as a modal while the page is settled", "/modal-login.html?kind=dialog"],
    ["a fixed layer over the window, that comes after the settling", "/modal-login.html"],
  ])("says LOGIN_REQUIRED for one in %s", async (_what, path) => {
    const error = await rejectionOf(harness.take(path, { deps: { quietNetworkMs: 200 } }));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect(await openContexts()).toBe(0);
  });

  it("captures an app whose whole page is a fixed layer with a login form: the layer is the page", async () => {
    const capture = await harness.take("/app-shell.html");
    expect(capture.title).toBe("App");
  });
});

describe("a landing page with a login inline, that a redirect led to", () => {
  it("captures it: one password field in a form, but the page is about something else", async () => {
    const capture = await harness.take(redirectPath("/landing-login.html"));
    expect(capture.title).toBe("Acme");
    expect(capture.finalUrl).toBe(`${harness.server.origin}/landing-login.html`);
  });
});

describe("a page that replaces itself by another while it is settled", () => {
  const quick = { deps: { quietNetworkMs: 200 } };

  it("captures the new page, and records where it ended", async () => {
    const capture = await harness.take("/replace-midway.html", quick);
    expect(capture.title).toBe("Account");
    expect(capture.elements.map((element) => element.selector)).toContain("#save");
    expect(capture.finalUrl).toBe(`${harness.server.origin}/account.html`);
    expect(capture.page.url).toBe(`${harness.server.origin}/replace-midway.html`);
  });

  it("looks at the answer of the new page like at the first one: a 401 is LOGIN_REQUIRED", async () => {
    const error = await rejectionOf(
      harness.take(`/replace-midway.html?to=${encodeURIComponent(statusPath(401))}`, quick),
    );
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect(await openContexts()).toBe(0);
  });

  it("says INVALID_INPUT for a page that keeps replacing itself, after the first and three more", async () => {
    const asked = (): number =>
      harness.server.requests.filter((request) => request.url === "/replace-midway.html?loop")
        .length;
    const before = asked();
    const error = await rejectionOf(harness.take("/replace-midway.html?loop", quick));
    expect(error).toMatchObject({ code: "INVALID_INPUT", retryable: false });
    expect((error as Error).message).toContain(harness.server.origin);
    // The page asked for, then one document for each round that saw it replaced (the first and three more).
    expect(asked() - before).toBe(5);
    expect(await openContexts()).toBe(0);
  });

  it("says TIMEOUT when the page it goes to never answers, within the time of the whole capture", async () => {
    const started = Date.now();
    const error = await rejectionOf(
      harness.take(`/replace-midway.html?to=${encodeURIComponent(HANG_PATH)}`, {
        deps: { quietNetworkMs: 200, navigationTimeoutMs: 30_000, captureTimeoutMs: 2000 },
      }),
    );
    expect(error).toMatchObject({ code: "TIMEOUT", retryable: true });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(await openContexts()).toBe(0);
  });

  it("says UNREACHABLE for a page that sends the browser to a place that is not a web address", async () => {
    const error = await rejectionOf(
      harness.take(`/replace-midway.html?to=${encodeURIComponent("about:blank")}`, quick),
    );
    expect(error).toMatchObject({ code: "UNREACHABLE" });
    expect(await openContexts()).toBe(0);
  });
});

describe("a prefix of language in front of the path", () => {
  const moved = (query: string): string => `/lang-moved.html?${query}`;
  const quick = { deps: { quietNetworkMs: 200 } };

  it.each([
    ["the page declares it in its lang", "to=/en/lang-moved.html&lang=en"],
    ["the page names it in a hreflang", "to=/fr/lang-moved.html&lang=en&hreflang=fr"],
  ])("is not another page when %s", async (_why, query) => {
    const capture = await harness.take(moved(query), quick);
    expect(capture.title).toBe("Language");
  });

  it.each([
    ["the page says nothing about its language", "to=/ai/lang-moved.html"],
    ["the page declares it, but it is no language", "to=/ai/lang-moved.html&lang=ai"],
  ])("is another page when %s: with one password field, LOGIN_REQUIRED", async (_why, query) => {
    const error = await rejectionOf(harness.take(moved(query), quick));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
  });
});

describe("a page that answers with an error status", () => {
  it.each([404, 500])("captures a %i as the page it is, with its own problems", async (code) => {
    const capture = await harness.take(statusPath(code));
    expect(capture.elements.map((element) => element.selector)).toEqual(["#ok"]);
    expect(capture.finalUrl).toBeUndefined();
  });
});

describe("a redirect to another page", () => {
  it("records where the browser ended, and keeps the page that was asked for as the identity", async () => {
    const asked = redirectPath("/account.html");
    const capture = await harness.take(asked);
    expect(capture.finalUrl).toBe(`${harness.server.origin}/account.html`);
    expect(capture.page.url).toBe(`${harness.server.origin}${asked}`);
    expect(capture.title).toBe("Account");
  });

  it("records nothing for a page that was not redirected", async () => {
    const capture = await harness.take("/account.html");
    expect(capture.finalUrl).toBeUndefined();
    expect(capture.page.url).toBe(`${harness.server.origin}/account.html`);
  });
});

describe("an address that is not a web page", () => {
  it.each([
    ["a PDF shown inline", PDF_PATH],
    ["a download", DOWNLOAD_PATH],
    ["JSON", JSON_PATH],
  ])("says INVALID_INPUT for %s, and closes what it opened", async (_what, path) => {
    const error = await rejectionOf(harness.take(path));
    expect(error).toMatchObject({ code: "INVALID_INPUT", retryable: false });
    expect((error as Error).message).toContain(harness.server.origin);
    expect((error as Error).message).not.toContain(path);
    expect(await openContexts()).toBe(0);
  });

  it("says UNREACHABLE, and not worth another try, for https on a server that speaks http", async () => {
    const httpsOrigin = harness.server.origin.replace("http:", "https:");
    const error = await rejectionOf(
      createUrlCapture({
        browser: harness.provider,
        artifacts: harness.artifacts,
        clock: fixedClock,
      }).capture(
        target(`${httpsOrigin}/account.html`),
        DEFAULT_VIEWPORTS.desktop,
        context(),
        idleSignal,
      ),
    );
    expect(error).toMatchObject({ code: "UNREACHABLE", retryable: false });
    expect((error as Error).message).toMatch(/certificate/i);
  });
});

describe("an error from what the caller does with the open page", () => {
  it("stays the caller's own: a TIMEOUT of an analyzer is not taken for a font that never arrived", async () => {
    const error = await rejectionOf(
      harness.inspect("/account.html", () =>
        Promise.reject(new FlawDotError("TIMEOUT", "The analyzer took too long.")),
      ),
    );
    expect(error).toMatchObject({ code: "TIMEOUT", message: "The analyzer took too long." });
    expect(await openContexts()).toBe(0);
  });
});

describe("a font that never arrives", () => {
  it("captures the page as it is, without waiting for the font, and photographs all of it", async () => {
    const started = Date.now();
    const capture = await harness.take("/slow-font.html", {
      deps: { navigationTimeoutMs: 3500, quietNetworkMs: 200 },
    });
    // The page fills the window, 1440 × 900 CSS pixels (its body is shorter), at a pixel ratio of 1.
    expect(capture.screenshot).toMatchObject({ width: 1440, height: 900 });
    expect(pngSize(readFileSync(capture.screenshot.path))).toEqual({ width: 1440, height: 900 });
    expect(pngSize(readFileSync(capture.marked.path))).toEqual({ width: 1440, height: 900 });
    expect(capture.elements.map((element) => element.selector)).toEqual(["#ok"]);
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(await openContexts()).toBe(0);
  });
});
