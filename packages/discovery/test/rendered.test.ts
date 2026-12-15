import { FlawDotError, type RenderedLinks, type RenderedPage } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { RENDER_PAGE_CAP, RENDER_TOTAL_MS, createRenderSession } from "../src/rendered.js";
import { MAX_LINKS_PER_PAGE } from "../src/links.js";
import { never } from "./support/errors.js";

const ORIGIN = "https://site.test";

/** A port that answers from a table and records what it was asked. */
function fakePort(
  pages: Record<string, RenderedPage | Error>,
  onGet?: () => void,
): RenderedLinks & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async get(url) {
      calls.push(url);
      onGet?.();
      const page = pages[url];
      if (page === undefined) throw new FlawDotError("UNREACHABLE", "No answer.");
      if (page instanceof Error) throw page;
      return page;
    },
  };
}
const page = (links: string[], extra: Partial<RenderedPage> = {}): RenderedPage => ({
  links,
  finalUrl: `${ORIGIN}/`,
  ...extra,
});

describe("createRenderSession: what a read gives", () => {
  it("gives the links that are pages of the site, normalized, in order, with no duplicate", async () => {
    const port = fakePort({
      [`${ORIGIN}/`]: page([
        `${ORIGIN}/b`,
        `${ORIGIN}/a/`,
        `${ORIGIN}/b#x`,
        "//evil.example/x",
        "javascript:void(0)",
        "mailto:a@b.test",
        "https://other.test/page",
        "https://user:pw@site.test/x",
        `${ORIGIN}/file.pdf`,
        `${ORIGIN}/c?utm_source=z`,
      ]),
    });
    const read = await createRenderSession(port).read(`${ORIGIN}/`, ORIGIN, never);
    expect(read?.links).toEqual([`${ORIGIN}/b`, `${ORIGIN}/a`, `${ORIGIN}/c`]);
    expect(read?.finalUrl).toBe(`${ORIGIN}/`);
  });

  it("gives the drawn page as html, when there is one", async () => {
    const port = fakePort({
      [`${ORIGIN}/a`]: page([], { finalUrl: `${ORIGIN}/a`, html: "<main></main>" }),
      [`${ORIGIN}/b`]: page([], { finalUrl: `${ORIGIN}/b` }),
    });
    const session = createRenderSession(port);
    expect((await session.read(`${ORIGIN}/a`, ORIGIN, never))?.html).toBe("<main></main>");
    expect((await session.read(`${ORIGIN}/b`, ORIGIN, never))?.html).toBeUndefined();
  });

  it("gives where the page ended, normalized, when a script moved it on the origin", async () => {
    const port = fakePort({
      [`${ORIGIN}/`]: page(["/x"], { finalUrl: `${ORIGIN}/en/?utm_medium=a#top` }),
    });
    const read = await createRenderSession(port).read(`${ORIGIN}/`, ORIGIN, never);
    expect(read?.finalUrl).toBe(`${ORIGIN}/en`);
    expect(read?.links).toEqual([`${ORIGIN}/x`]);
  });

  it("keeps at most the first links of a page", async () => {
    const many = Array.from(
      { length: MAX_LINKS_PER_PAGE + 50 },
      (_, n) => `${ORIGIN}/p${String(n)}`,
    );
    const read = await createRenderSession(fakePort({ [`${ORIGIN}/`]: page(many) })).read(
      `${ORIGIN}/`,
      ORIGIN,
      never,
    );
    expect(read?.links).toHaveLength(MAX_LINKS_PER_PAGE);
    expect(read?.links[0]).toBe(`${ORIGIN}/p0`);
  });
});

describe("createRenderSession: a page that ended off the origin", () => {
  it.each([
    ["another origin", "https://other.test/landed"],
    ["another scheme", "http://site.test/landed"],
    ["an address with a password", "https://user:pw@site.test/landed"],
    ["the error page of the browser", "chrome-error://chromewebdata/"],
    ["something that is not an address", "not an address"],
  ])("is not read when it ended on %s, and its links are dropped", async (_name, finalUrl) => {
    const port = fakePort({ [`${ORIGIN}/`]: page([`${ORIGIN}/a`], { finalUrl }) });
    expect(await createRenderSession(port).read(`${ORIGIN}/`, ORIGIN, never)).toBeNull();
  });
});

describe("createRenderSession: when it goes wrong", () => {
  it("leaves out a page that did not answer, whatever the reason, and goes on", async () => {
    const port = fakePort({
      [`${ORIGIN}/timeout`]: new FlawDotError("TIMEOUT", "Too slow."),
      [`${ORIGIN}/login`]: new FlawDotError("LOGIN_REQUIRED", "Login."),
      [`${ORIGIN}/boom`]: new Error("boom"),
      [`${ORIGIN}/ok`]: page([`${ORIGIN}/x`], { finalUrl: `${ORIGIN}/ok` }),
    });
    const session = createRenderSession(port);
    for (const path of ["/timeout", "/login", "/boom", "/missing"]) {
      expect(await session.read(`${ORIGIN}${path}`, ORIGIN, never)).toBeNull();
    }
    expect((await session.read(`${ORIGIN}/ok`, ORIGIN, never))?.links).toEqual([`${ORIGIN}/x`]);
  });

  it("goes on with CANCELLED, which is not a fact about the page", async () => {
    const port = fakePort({ [`${ORIGIN}/`]: new FlawDotError("CANCELLED", "Cancelled.") });
    await expect(createRenderSession(port).read(`${ORIGIN}/`, ORIGIN, never)).rejects.toMatchObject(
      {
        code: "CANCELLED",
      },
    );
  });

  it("says CANCELLED when the signal was aborted before it, without asking the port", async () => {
    const controller = new AbortController();
    controller.abort();
    const port = fakePort({ [`${ORIGIN}/`]: page([]) });
    await expect(
      createRenderSession(port).read(`${ORIGIN}/`, ORIGIN, controller.signal),
    ).rejects.toMatchObject({ code: "CANCELLED" });
    expect(port.calls).toEqual([]);
  });

  it("says CANCELLED when the signal was aborted during the read, whatever error that gave", async () => {
    const controller = new AbortController();
    const port = fakePort({ [`${ORIGIN}/`]: new Error("closed") }, () => controller.abort());
    await expect(
      createRenderSession(port).read(`${ORIGIN}/`, ORIGIN, controller.signal),
    ).rejects.toMatchObject({ code: "CANCELLED" });
  });
});

describe("createRenderSession: how much it reads", () => {
  const some = (count: number): Record<string, RenderedPage> =>
    Object.fromEntries(
      Array.from({ length: count }, (_, n) => [`${ORIGIN}/p${String(n)}`, page([])]),
    );

  it("has a limit on the pages it reads, and says how many are left", async () => {
    expect(RENDER_PAGE_CAP).toBe(40);
    const port = fakePort(some(5));
    const session = createRenderSession(port, { pageCap: 3 });
    expect(session.remaining()).toBe(3);
    for (let n = 0; n < 3; n += 1) await session.read(`${ORIGIN}/p${String(n)}`, ORIGIN, never);
    expect(session.reads).toBe(3);
    expect(session.canRead()).toBe(false);
    expect(session.remaining()).toBe(0);
    expect(await session.read(`${ORIGIN}/p3`, ORIGIN, never)).toBeNull();
    expect(port.calls).toHaveLength(3);
    expect(session.reads).toBe(3);
  });

  it("counts a read that failed: it used the browser", async () => {
    const session = createRenderSession(fakePort({}), { pageCap: 2 });
    await session.read(`${ORIGIN}/a`, ORIGIN, never);
    await session.read(`${ORIGIN}/b`, ORIGIN, never);
    expect(session.canRead()).toBe(false);
  });

  it("has a limit on the time the reads took, counted from what they took and not from the clock", async () => {
    expect(RENDER_TOTAL_MS).toBe(90_000);
    let clock = 0;
    const port = fakePort(some(10), () => {
      clock += 30_000;
    });
    const session = createRenderSession(port, { totalMs: 70_000, now: () => clock });
    await session.read(`${ORIGIN}/p0`, ORIGIN, never);
    await session.read(`${ORIGIN}/p1`, ORIGIN, never);
    expect(session.canRead()).toBe(true); // 60 s spent of 70
    await session.read(`${ORIGIN}/p2`, ORIGIN, never);
    expect(session.canRead()).toBe(false);
    expect(session.remaining()).toBe(0);
    expect(await session.read(`${ORIGIN}/p3`, ORIGIN, never)).toBeNull();
    expect(port.calls).toHaveLength(3);
  });

  it("does not count the time that passes between reads", async () => {
    let clock = 0;
    const port = fakePort(some(5));
    const session = createRenderSession(port, { totalMs: 100, now: () => clock });
    for (let n = 0; n < 5; n += 1) {
      clock += 10_000;
      await session.read(`${ORIGIN}/p${String(n)}`, ORIGIN, never);
    }
    expect(session.canRead()).toBe(true);
    expect(port.calls).toHaveLength(5);
  });

  it("counts a read that ended with an error in the time as well", async () => {
    let clock = 0;
    const port = fakePort({}, () => {
      clock += 60_000;
    });
    const session = createRenderSession(port, { totalMs: 100_000, now: () => clock });
    await session.read(`${ORIGIN}/a`, ORIGIN, never);
    await session.read(`${ORIGIN}/b`, ORIGIN, never);
    expect(session.canRead()).toBe(false);
  });
});
