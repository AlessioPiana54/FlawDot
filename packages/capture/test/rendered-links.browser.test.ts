import { describe, expect, it, vi } from "vitest";
import { createRenderedLinks, type RenderedLinksDeps } from "../src/index.js";
import {
  HANG_PATH,
  LOOP_PATH,
  PDF_PATH,
  flipPath,
  redirectOutPath,
  redirectPath,
  startFixtureServer,
  statusPath,
} from "./support/fixture-server.js";
import { useBrowserHarness } from "./support/harness.js";
import { idleSignal, rejectionOf } from "./support/fakes.js";

// The pages of a single-page app as a browser draws them: the links that a script builds, where the page ended, and
// the proof that a page never takes the browser off its origin. One Chromium for the whole file.
const harness = useBrowserHarness();

const reader = (deps: Partial<RenderedLinksDeps> = {}) =>
  createRenderedLinks({ browser: harness.provider, ...deps });
const at = (path: string): string => `${harness.server.origin}${path}`;
const openContexts = async (): Promise<number> => (await harness.provider.get()).contexts().length;

describe("the links that a script builds", () => {
  it("gives the links of each level of a single-page app, and the text of the page has none of them", async () => {
    const text = await (await fetch(at("/spa-js/"))).text();
    expect(text).not.toMatch(/<a[\s>]/);

    const home = await reader().get(at("/spa-js/"), idleSignal);
    expect(home.links).toEqual([at("/spa-js/products"), at("/spa-js/about"), at("/spa-js/docs")]);
    expect(home.finalUrl).toBe(at("/spa-js/"));
    expect(home.html).toContain("Products");

    const products = await reader().get(at("/spa-js/products"), idleSignal);
    expect(products.links).toEqual([at("/spa-js/products/1"), at("/spa-js/products/2")]);
    const one = await reader().get(at("/spa-js/products/1"), idleSignal);
    expect(one.links).toEqual([at("/spa-js/products/1/specs")]);
    expect(await openContexts()).toBe(0);
  });

  it("gives every link as the browser resolves it, hostile ones too, and leaves out what is not a link to a page", async () => {
    const page = await reader().get(at("/spa-js/hostile"), idleSignal);
    expect(page.links).toEqual([
      at("/spa-js/ok"),
      "http://evil.example/x",
      "javascript:void(0)",
      "mailto:a@b.test",
      "http://user:pw@127.0.0.1:1/x",
      "https://other.test/p",
      at("/spa-js/area"),
      at("/spa-js/in-svg"),
      at("/spa-js/in-open"),
    ]);
    // Not there: a place in the page, an empty link, a download, a closed shadow root, a template.
    for (const absent of ["frag", "dl", "in-closed", "in-template"]) {
      expect(page.links.join(" ")).not.toContain(absent);
    }
  });

  it("gives the links of a menu that a script builds beside written ones, and says LOGIN_REQUIRED for a login that comes over the page", async () => {
    const text = await (await fetch(at("/mixed-nav.html"))).text();
    expect(text).toContain('href="/privacy"');
    expect(text).not.toContain('href="/products"');
    const mixed = await reader().get(at("/mixed-nav.html"), idleSignal);
    expect(mixed.links).toEqual([
      at("/products"),
      at("/about"),
      at("/mixed-nav.html#/cart"),
      at("/privacy"),
      at("/map"),
      at("/legal"),
    ]);

    // A <dialog> with a password field opens over the page after it has loaded, while the address stays where it is.
    const error = await rejectionOf(reader().get(at("/modal-login.html?kind=dialog"), idleSignal));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect(await openContexts()).toBe(0);
  });

  it("opens the menus that say they open, without a click, and leaves alone what only a click opens or what submits", async () => {
    const menus = await reader().get(at("/menus.html"), idleSignal);
    expect(menus.links).toEqual([
      at("/menus/in-details"), // a <details> that builds its links when it opens
      at("/menus/products"), // the link that opens a menu is a link too
      at("/menus/on-hover"), // a menu that builds its links under the mouse, and removes them when it leaves
      at("/menus/products/new"),
    ]);
    expect(menus.links).not.toContain(at("/menus/click-only"));
    // The submit button that says it opens a menu was passed over by the mouse, never pressed.
    expect(
      harness.server.requests.filter((request) => request.url.startsWith("/menus/post")),
    ).toEqual([]);
    expect(await openContexts()).toBe(0);
  });

  it("gives where the page ended when a script moved its address, and leaves out a page too large to come as html", async () => {
    const moved = await reader().get(at("/spa-js/moves"), idleSignal);
    expect(moved.finalUrl).toBe(at("/spa-js/moved-here"));
    expect(moved.links).toEqual([at("/spa-js/after-the-move")]);

    const big = await reader().get(at("/spa-js/big"), idleSignal);
    expect(big.html).toBeUndefined();
    expect(big.links).toEqual([at("/spa-js/small-link")]);
  });
});

describe("a page never takes the browser off its origin", () => {
  it("stops a redirect, a script and a chain of redirects before a request reaches the other site, and lets a frame be", async () => {
    const other = await startFixtureServer();
    try {
      const away = `${other.origin}/x`;
      const redirected = await rejectionOf(reader().get(at(redirectOutPath(away)), idleSignal));
      expect(redirected).toMatchObject({ code: "UNREACHABLE" });

      // A script that tries to leave is ignored: the page stays where it is, and is read as it is.
      const leaveUrl = at(`/spa-js/leave?to=${encodeURIComponent(away)}`);
      const scripted = await reader().get(leaveUrl, idleSignal);
      expect(scripted.finalUrl).toBe(leaveUrl);
      expect(scripted.links).toEqual([]);

      const chained = await rejectionOf(
        reader().get(at(redirectPath(redirectOutPath(away))), idleSignal),
      );
      expect(chained).toMatchObject({ code: "UNREACHABLE" });

      const framed = await reader().get(
        at(`/spa-js/frame?to=${encodeURIComponent(`${other.origin}/framed`)}`),
        idleSignal,
      );
      expect(framed.links).toEqual([at("/spa-js/with-a-frame")]);

      expect(other.requests).toEqual([]);
      expect(await openContexts()).toBe(0);
    } finally {
      await other.close();
    }
  });

  it("asks each page of a chain once, so a server cannot answer differently the second time", async () => {
    const other = await startFixtureServer();
    try {
      const flip = flipPath(`${other.origin}/x`);
      const asked = (path: string): number =>
        harness.server.requests.filter((r) => r.url === path).length;
      const [flipBefore, productsBefore] = [asked(flip), asked("/spa-js/products")];
      const page = await reader().get(at(redirectPath(flip)), idleSignal);
      // A first hop on this origin leads to a redirect that answers differently the second time: it is asked once.
      expect(page.finalUrl).toBe(at("/spa-js/products"));
      expect(other.requests).toEqual([]);
      expect(asked(flip) - flipBefore).toBe(1);
      expect(asked("/spa-js/products") - productsBefore).toBe(1);
    } finally {
      await other.close();
    }
  });

  it("stops a redirect that never ends, after the most hops that are allowed", async () => {
    const before = harness.server.requests.filter((r) => r.url === LOOP_PATH).length;
    const error = await rejectionOf(reader().get(at(LOOP_PATH), idleSignal));
    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect(harness.server.requests.filter((r) => r.url === LOOP_PATH).length - before).toBe(6);
  });

  it("follows a redirect that stays on the origin to where it ends", async () => {
    const page = await reader().get(at(redirectPath("/spa-js/products")), idleSignal);
    expect(page.finalUrl).toBe(at("/spa-js/products"));
    expect(page.links).toEqual([at("/spa-js/products/1"), at("/spa-js/products/2")]);
  });
});

describe("a page that moves by itself", () => {
  it("is read where its script sent it, also when that address redirects", async () => {
    for (const path of ["/spa-js/locale", "/spa-js/locale-redirect"]) {
      const page = await reader().get(at(path), idleSignal);
      expect(page.finalUrl).toBe(at("/spa-js/products"));
      expect(page.links).toEqual([at("/spa-js/products/1"), at("/spa-js/products/2")]);
    }
  });

  it("is checked where its script sends it: a redirect to a login is a login", async () => {
    const error = await rejectionOf(reader().get(at("/spa-js/locale-login"), idleSignal));
    expect(error).toMatchObject({ code: "LOGIN_REQUIRED" });
    expect(await openContexts()).toBe(0);
  });

  it("is not read when it never stops replacing itself, and says so", async () => {
    // A short wait for a quiet network, so that each round is short: the page is never quiet.
    const error = await rejectionOf(
      reader({ quietNetworkMs: 300 }).get(at("/spa-js/restless"), idleSignal),
    );
    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect(await openContexts()).toBe(0);
  });

  it("is read without the form that its script submits: only GET navigations are made", async () => {
    const page = await reader().get(at("/spa-js/post"), idleSignal);
    expect(page.links).toEqual([at("/spa-js/after-post")]);
    expect(harness.server.requests.filter((r) => r.method !== "GET")).toEqual([]);
  });
});

describe("when the page does not answer, or is not a page", () => {
  it("says CANCELLED when it is aborted while the page is held up, and closes its context", async () => {
    const controller = new AbortController();
    const asked = (): number => harness.server.requests.filter((r) => r.url === HANG_PATH).length;
    const before = asked();
    const pending = reader().get(at(HANG_PATH), controller.signal);
    // The abort comes from an event (the server saw the request) and not from a timer. The wait of `vi.waitFor` is
    // 1 s unless said, and a Chromium that starts while every core is busy took longer than that to ask for the page
    // (measured in a full `check:task`): the first wait has 20 s, only as the limit of a request that never comes.
    // If it fails the read is aborted anyway, so that no browser context stays open for the cases that follow.
    await vi
      .waitFor(
        () => {
          if (asked() <= before) throw new Error("the server has not seen the request yet");
        },
        { timeout: 20_000 },
      )
      .catch((error: unknown) => {
        controller.abort();
        throw error;
      });
    await vi.waitFor(() => expect(asked()).toBeGreaterThan(before));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
    expect(await openContexts()).toBe(0);
  });

  it("says TIMEOUT when the whole read takes longer than its limit, and closes its context", async () => {
    const error = await rejectionOf(reader({ pageTimeoutMs: 1500 }).get(at(HANG_PATH), idleSignal));
    expect(error).toMatchObject({ code: "TIMEOUT" });
    expect(await openContexts()).toBe(0);
  });

  it.each([
    ["a login", statusPath(401), "LOGIN_REQUIRED"],
    ["an error status", statusPath(404), "INVALID_INPUT"],
    ["a file that is not a page", PDF_PATH, "INVALID_INPUT"],
  ])("says %s as an error, naming only the origin", async (_name, path, code) => {
    const error = await rejectionOf(reader().get(at(path), idleSignal));
    expect(error).toMatchObject({ code });
    expect((error as Error).message).not.toContain(path);
  });

  it("refuses an address that is not a web address before it opens anything", async () => {
    const error = await rejectionOf(reader().get("file:///etc/passwd", idleSignal));
    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect(await openContexts()).toBe(0);
  });
});
