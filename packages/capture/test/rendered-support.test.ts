import type { Route } from "playwright-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deadlineSignal } from "../src/deadline.js";
import { RENDERED_LIMITS, parseRenderedReport } from "../src/rendered-raw.js";
import { routeWithinOrigin } from "../src/same-origin-route.js";

const ORIGIN = "https://site.test";

describe("deadlineSignal", () => {
  it("aborts when the time is up, and says that it was the time", () => {
    vi.useFakeTimers();
    try {
      const deadline = deadlineSignal(
        { aborted: false, addEventListener() {}, removeEventListener() {} },
        100,
      );
      expect(deadline.signal.aborted).toBe(false);
      vi.advanceTimersByTime(99);
      expect(deadline.signal.aborted).toBe(false);
      vi.advanceTimersByTime(1);
      expect(deadline.signal.aborted).toBe(true);
      expect(deadline.expired()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("aborts when the parent aborts, and says that it was not the time", () => {
    const parent = new AbortController();
    const deadline = deadlineSignal(parent.signal, 60_000);
    parent.abort();
    expect(deadline.signal.aborted).toBe(true);
    expect(deadline.expired()).toBe(false);
    deadline.dispose();
  });

  it("is aborted at once by a parent that was aborted before", () => {
    const parent = new AbortController();
    parent.abort();
    const deadline = deadlineSignal(parent.signal, 60_000);
    expect(deadline.signal.aborted).toBe(true);
    expect(deadline.expired()).toBe(false);
    deadline.dispose();
  });

  it("does not abort after it is disposed, and lets go of the parent", () => {
    vi.useFakeTimers();
    try {
      const listeners: (() => void)[] = [];
      const parent = {
        aborted: false,
        addEventListener: (_type: "abort", listener: () => void) => listeners.push(listener),
        removeEventListener: (_type: "abort", listener: () => void) => {
          listeners.splice(listeners.indexOf(listener), 1);
        },
      };
      const deadline = deadlineSignal(parent, 100);
      expect(listeners).toHaveLength(1);
      deadline.dispose();
      expect(listeners).toHaveLength(0);
      vi.advanceTimersByTime(1000);
      expect(deadline.signal.aborted).toBe(false);
      expect(deadline.expired()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not abort for the time once the timer is stopped, and still aborts with the parent", () => {
    vi.useFakeTimers();
    try {
      const parent = new AbortController();
      const deadline = deadlineSignal(parent.signal, 100);
      deadline.stopTimer();
      vi.advanceTimersByTime(1000);
      expect(deadline.signal.aborted).toBe(false);
      expect(deadline.expired()).toBe(false);
      parent.abort();
      expect(deadline.signal.aborted).toBe(true);
      deadline.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("parseRenderedReport", () => {
  it("keeps the links that are text, and the html that is text", () => {
    expect(
      parseRenderedReport({ links: ["https://site.test/a", "/b"], html: "<main></main>" }),
    ).toEqual({
      links: ["https://site.test/a", "/b"],
      html: "<main></main>",
    });
  });

  it("drops what is not a text, or is too long, and the html that is too large or not a text", () => {
    const long = "x".repeat(RENDERED_LIMITS.maxLength + 1);
    expect(parseRenderedReport({ links: ["/a", 1, null, {}, long, "/b"], html: null })).toEqual({
      links: ["/a", "/b"],
      html: null,
    });
    expect(
      parseRenderedReport({ links: [], html: "x".repeat(RENDERED_LIMITS.maxHtml + 1) }).html,
    ).toBeNull();
    expect(parseRenderedReport({ links: [], html: 5 }).html).toBeNull();
    expect(parseRenderedReport({ links: [] }).html).toBeNull();
  });

  it("keeps a link of the longest length, and no more links than are allowed", () => {
    const longest = "x".repeat(RENDERED_LIMITS.maxLength);
    expect(parseRenderedReport({ links: [longest], html: null }).links).toEqual([longest]);
    const many = Array.from({ length: RENDERED_LIMITS.maxLinks + 10 }, (_, n) => `/p${String(n)}`);
    expect(parseRenderedReport({ links: many, html: null }).links).toHaveLength(
      RENDERED_LIMITS.maxLinks,
    );
  });

  it("keeps html of the largest size", () => {
    const html = "x".repeat(RENDERED_LIMITS.maxHtml);
    expect(parseRenderedReport({ links: [], html }).html).toBe(html);
  });

  it.each([null, undefined, "text", 5, [], {}, { links: "no" }, { links: null }])(
    "says INTERNAL when the answer is not the shape that the script gives (%j)",
    (value) => {
      expect(() => parseRenderedReport(value)).toThrow(/not understood/);
    },
  );
});

/** A route as Playwright gives it to a handler, with a table of what each address answers. */
function fakeRoute(
  url: string,
  options: {
    type?: string;
    /** The request is made by a frame inside the page, not by the page itself. */
    inFrame?: boolean;
    method?: string;
    answers?: Record<string, { status: number; location?: string }>;
  } = {},
) {
  const calls: string[] = [];
  const fetched: string[] = [];
  const fulfilled: number[] = [];
  const route = {
    request: () => ({
      resourceType: () => options.type ?? "document",
      url: () => url,
      method: () => options.method ?? "GET",
      frame: () => ({ parentFrame: () => (options.inFrame === true ? {} : null) }),
    }),
    async fetch(args: { url?: string; maxRedirects?: number }) {
      const asked = args.url ?? url;
      fetched.push(`${asked} maxRedirects=${String(args.maxRedirects)}`);
      const answer = options.answers?.[asked] ?? { status: 200 };
      return {
        status: () => answer.status,
        headers: () => (answer.location === undefined ? {} : { location: answer.location }),
      };
    },
    fulfill: async (args: { response: { status(): number } }) => {
      calls.push("fulfill");
      fulfilled.push(args.response.status());
    },
    abort: async (reason: string) => void calls.push(`abort:${reason}`),
    continue: async () => void calls.push("continue"),
  };
  return { route: route as unknown as Route, calls, fetched, fulfilled };
}

describe("routeWithinOrigin", () => {
  const followed: string[] = [];
  let asked = true;
  const handle = routeWithinOrigin(ORIGIN, {
    followed: (target) => followed.push(target),
    asked: () => asked,
  });
  beforeEach(() => {
    followed.length = 0;
    asked = true;
  });

  it("lets through what is not a page: a script, an image, a call of the page", async () => {
    for (const type of ["script", "image", "fetch", "xhr", "font", "stylesheet"]) {
      const { route, calls, fetched } = fakeRoute("https://cdn.test/lib.js", { type });
      await handle(route);
      expect(calls).toEqual(["continue"]);
      expect(fetched).toEqual([]);
    }
  });

  it("lets through a page that is not on the network, which cannot leave the machine", async () => {
    for (const url of ["about:blank", "data:text/html,x", "blob:https://site.test/1"]) {
      const { route, calls } = fakeRoute(url);
      await handle(route);
      expect(calls).toEqual(["continue"]);
    }
  });

  it.each([
    ["another origin", "https://other.test/page"],
    ["another scheme", "http://site.test/page"],
    ["a port", "https://site.test:8443/page"],
    ["an address with a password", "https://user:pw@site.test/page"],
  ])("stops a page on %s before it is asked", async (_name, url) => {
    const { route, calls, fetched } = fakeRoute(url);
    await handle(route);
    expect(calls).toEqual(["abort:blockedbyclient"]);
    expect(fetched).toEqual([]);
    expect(followed).toEqual([]);
  });

  it.each(["POST", "PUT", "DELETE", "PATCH"])(
    "stops a page that is asked with %s before it is asked: only GET is made",
    async (method) => {
      const { route, calls, fetched } = fakeRoute(`${ORIGIN}/submit`, { method });
      await handle(route);
      expect(calls).toEqual(["abort:blockedbyclient"]);
      expect(fetched).toEqual([]);
      expect(followed).toEqual([]);
    },
  );

  it("lets through what is not a page whatever its method: a call of the page is not a navigation", async () => {
    const { route, calls } = fakeRoute("https://api.test/save", { type: "fetch", method: "POST" });
    await handle(route);
    expect(calls).toEqual(["continue"]);
  });

  it("only ignores a page that a script of the page goes to, so the page stays where it is and can be read", async () => {
    asked = false;
    for (const url of ["https://other.test/page", `${ORIGIN}/page`]) {
      const blocked = fakeRoute(url, { method: url.startsWith(ORIGIN) ? "POST" : "GET" });
      await handle(blocked.route);
      expect(blocked.calls).toEqual(["abort:aborted"]);
    }
    const redirected = fakeRoute(`${ORIGIN}/a`, {
      answers: { [`${ORIGIN}/a`]: { status: 302, location: "https://other.test/x" } },
    });
    await handle(redirected.route);
    expect(redirected.calls).toEqual(["abort:aborted"]);
  });

  it("asks a page of the origin once, without following any redirect, and shows what was asked", async () => {
    const { route, calls, fetched, fulfilled } = fakeRoute(`${ORIGIN}/page`);
    await handle(route);
    expect(fetched).toEqual([`${ORIGIN}/page maxRedirects=0`]);
    expect(calls).toEqual(["fulfill"]);
    expect(fulfilled).toEqual([200]);
    expect(followed).toEqual([]);
  });

  it("never shows a redirect to the browser, which would follow it where no handler sees the next hop", async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      followed.length = 0;
      const { route, calls, fulfilled } = fakeRoute(`${ORIGIN}/a`, {
        answers: { [`${ORIGIN}/a`]: { status, location: "/b?x=1" } },
      });
      await handle(route);
      expect(calls).toEqual(["abort:aborted"]);
      expect(fulfilled).toEqual([]);
      expect(followed).toEqual([`${ORIGIN}/b?x=1`]); // for the reader to ask, which the handler then looks at again
    }
  });

  it("resolves the place that a redirect goes to against the page that sent it", async () => {
    const { route } = fakeRoute(`${ORIGIN}/dir/a`, {
      answers: { [`${ORIGIN}/dir/a`]: { status: 302, location: "b" } },
    });
    await handle(route);
    expect(followed).toEqual([`${ORIGIN}/dir/b`]);
  });

  it("does not follow a redirect of a frame inside the page: only the page itself is taken on", async () => {
    const { route, calls } = fakeRoute(`${ORIGIN}/a`, {
      inFrame: true,
      answers: { [`${ORIGIN}/a`]: { status: 302, location: "/b" } },
    });
    await handle(route);
    expect(calls).toEqual(["abort:aborted"]);
    expect(followed).toEqual([]);
  });

  it.each([
    ["to another origin", "https://other.test/x"],
    ["to an address with a password", "https://user:pw@site.test/x"],
    ["to a script", "javascript:alert(1)"],
    ["to an address that cannot be read", "http://"],
  ])(
    "stops a redirect %s before it is asked, and does not say where it went",
    async (_name, location) => {
      const { route, calls, fetched } = fakeRoute(`${ORIGIN}/a`, {
        answers: { [`${ORIGIN}/a`]: { status: 302, location } },
      });
      await handle(route);
      expect(calls).toEqual(["abort:blockedbyclient"]);
      expect(fetched).toEqual([`${ORIGIN}/a maxRedirects=0`]);
      expect(followed).toEqual([]);
    },
  );

  it("shows an answer with a redirect status and no place to go: it is the page that was given", async () => {
    for (const status of [300, 304, 302]) {
      const { route, calls, fulfilled } = fakeRoute(`${ORIGIN}/a`, {
        answers: { [`${ORIGIN}/a`]: { status } },
      });
      await handle(route);
      expect(calls).toEqual(["fulfill"]);
      expect(fulfilled).toEqual([status]);
    }
    expect(followed).toEqual([]);
  });

  it("aborts when the page cannot be asked, and does not throw when the page is already gone", async () => {
    const failing = fakeRoute(`${ORIGIN}/a`);
    failing.route.fetch = () => Promise.reject(new Error("net::ERR_FAILED"));
    await handle(failing.route);
    expect(failing.calls).toEqual(["abort:failed"]);

    const gone = fakeRoute("https://other.test/x");
    gone.route.abort = () => Promise.reject(new Error("Target closed"));
    await expect(handle(gone.route)).resolves.toBeUndefined();
  });
});
