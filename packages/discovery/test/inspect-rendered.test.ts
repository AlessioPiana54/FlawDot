import { FlawDotError, type RenderedPage } from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import type { FoundPage, SearchTrace } from "../src/find-pages.js";
import { inspectTemplates } from "../src/inspect.js";
import { createRenderSession } from "../src/rendered.js";
import { digestOf } from "../src/skeleton.js";
import { never } from "./support/errors.js";
import { fakeRendered, type FakeRendered } from "./support/fake-rendered.js";
import { ORIGIN, createMemoryHttp } from "./support/memory-http.js";
import type { Page, Site } from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const TEAM =
  "<header><nav></nav></header><main><section><ul><li><h2>n</h2></li></ul></section></main>";
const JOBS =
  "<header><nav></nav></header><main><form><label><input></label><button>go</button></form></main>";
const SHELL = "<div id=app></div>";
const at = (path: string): string => `${ORIGIN}${path}`;
const found = (path: string, inLinks = 0): FoundPage => ({
  url: at(path),
  templatePattern: "unused",
  inLinks,
  inSitemap: true,
});
const drawn = (path: string, body?: string, lang?: string): RenderedPage => ({
  links: [],
  finalUrl: at(path),
  ...(body === undefined
    ? {}
    : { html: `<html${lang === undefined ? "" : ` lang="${lang}"`}><body>${body}</body></html>` }),
});
const doc = (body: string): Page => ({ body: `<!doctype html><html><body>${body}</body></html>` });

interface Setup {
  readonly pages: readonly FoundPage[];
  readonly port: FakeRendered;
  readonly staticSite?: Record<string, Page>;
  /** The skeletons that the search left in the trace from the text of the pages (the shells). */
  readonly staticDigests?: Record<string, string>;
  readonly rendered?: readonly string[];
  readonly scripted?: boolean;
  readonly languages?: readonly string[];
  readonly session?: { pageCap?: number; totalMs?: number };
  readonly signal?: AbortSignal;
  readonly withoutSession?: boolean;
}

async function run(setup: Setup) {
  const fake = createMemoryHttp(new Map(Object.entries(setup.staticSite ?? {})) as Site, ORIGIN);
  const trace: SearchTrace = {
    digests: new Map(
      Object.entries(setup.staticDigests ?? {}).map(([path, body]) => [at(path), digestOf(body)]),
    ),
    languages: new Set(setup.languages ?? []),
    ...(setup.scripted === false ? {} : { scripted: true }),
    rendered: new Set((setup.rendered ?? []).map(at)),
  };
  const session = createRenderSession(setup.port, setup.session);
  const result = await inspectTemplates({
    http: fake.http,
    origin: ORIGIN,
    entry: at("/"),
    pages: setup.pages,
    trace,
    signal: setup.signal ?? never,
    ...(setup.withoutSession === true ? {} : { render: session }),
  });
  return { result, fake, trace, session };
}
const keys = (result: { groups: readonly { key: string }[] }): string[] =>
  result.groups.map((g) => g.key);

const THREE = [found("/shop/a", 3), found("/shop/b", 2), found("/shop/c", 1)];
const SHELLS = { "/shop/a": SHELL, "/shop/b": SHELL, "/shop/c": SHELL };

describe("inspectTemplates in a site that builds its pages with JavaScript", () => {
  it("reads the pages that stand for a group in the browser, one at a time, and tells the templates by what they drew", async () => {
    const port = fakeRendered({
      [at("/shop/a")]: drawn("/shop/a", TEAM),
      [at("/shop/b")]: drawn("/shop/b", TEAM),
      [at("/shop/c")]: drawn("/shop/c", JOBS),
    });
    const { result, fake } = await run({ pages: THREE, port, staticDigests: SHELLS });
    expect(port.calls).toEqual([at("/shop/a"), at("/shop/b"), at("/shop/c")]);
    expect(port.peak()).toBe(1);
    expect(fake.paths()).toEqual([]); // the text of the pages is not asked
    expect(result.groups).toHaveLength(2);
    expect(result.groups.every((g) => /^\/shop\/:slug#[0-9a-f]{8}$/.test(g.key))).toBe(true);
    expect(result.groups.every((g) => g.verified)).toBe(true);
  });

  it("keeps a group whole when the pages that it drew are alike", async () => {
    const port = fakeRendered({
      [at("/shop/a")]: drawn("/shop/a", TEAM),
      [at("/shop/b")]: drawn("/shop/b", TEAM),
      [at("/shop/c")]: drawn("/shop/c", TEAM),
    });
    const { result, trace } = await run({ pages: THREE, port, staticDigests: SHELLS });
    expect(keys(result)).toEqual(["/shop/:slug"]);
    expect(result.groups[0]?.verified).toBe(true);
    expect([...(trace.rendered ?? [])].sort()).toEqual(THREE.map((p) => p.url).sort());
  });

  it("does not take two shells for the same template: a group that the browser cannot read stays unchecked", async () => {
    const port = fakeRendered({
      [at("/shop/a")]: new FlawDotError("TIMEOUT", "Too slow."),
    });
    const { result } = await run({ pages: THREE, port, staticDigests: SHELLS });
    expect(keys(result)).toEqual(["/shop/:slug"]);
    expect(result.groups[0]?.verified).toBe(false);
    expect(result.unverified).toBe(1);
  });

  it("does not trust a skeleton from the text of a page, empty or not", async () => {
    const port = fakeRendered({
      [at("/shop/a")]: drawn("/shop/a", TEAM),
      [at("/shop/b")]: drawn("/shop/b", JOBS),
      [at("/shop/c")]: drawn("/shop/c", JOBS),
    });
    // The text of every page is the same shell with a main in it, as a server that sends the frame of the app does.
    const frame = "<main><div id=app></div></main>";
    const { result } = await run({
      pages: THREE,
      port,
      staticDigests: { "/shop/a": frame, "/shop/b": frame, "/shop/c": frame },
    });
    expect(port.calls).toHaveLength(3);
    expect(result.groups).toHaveLength(2);
  });

  it("does not read again a page that the search read in the browser", async () => {
    const port = fakeRendered({});
    const { result } = await run({
      pages: THREE,
      port,
      staticDigests: { "/shop/a": TEAM, "/shop/b": TEAM, "/shop/c": TEAM },
      rendered: ["/shop/a", "/shop/b", "/shop/c"],
    });
    expect(port.calls).toEqual([]);
    expect(keys(result)).toEqual(["/shop/:slug"]);
    expect(result.groups[0]?.verified).toBe(true);
  });

  it("does not keep a skeleton for a page that drew no html, because it was too large", async () => {
    const port = fakeRendered({
      [at("/shop/a")]: drawn("/shop/a"),
      [at("/shop/b")]: drawn("/shop/b"),
      [at("/shop/c")]: drawn("/shop/c"),
    });
    const { result, trace } = await run({ pages: THREE, port, staticDigests: SHELLS });
    expect(result.groups[0]?.verified).toBe(false);
    expect(trace.rendered?.size).toBe(0);
  });

  it("does not ask for the text of the pages when the browser cannot read them either", async () => {
    const port = fakeRendered({});
    const { fake } = await run({ pages: THREE, port, staticDigests: SHELLS });
    expect(fake.paths()).toEqual([]);
  });
});

describe("inspectTemplates: how much the browser reads here", () => {
  it("reads a group whole or not at all, with what is left of the limit of reads", async () => {
    const port = fakeRendered({
      [at("/shop/a")]: drawn("/shop/a", TEAM),
      [at("/shop/b")]: drawn("/shop/b", TEAM),
      [at("/shop/c")]: drawn("/shop/c", TEAM),
      [at("/pair/a")]: drawn("/pair/a", TEAM),
      [at("/pair/b")]: drawn("/pair/b", TEAM),
    });
    const { result } = await run({
      pages: [...THREE, found("/pair/a"), found("/pair/b")],
      port,
      staticDigests: { ...SHELLS, "/pair/a": SHELL, "/pair/b": SHELL },
      session: { pageCap: 2 },
    });
    // The group of 3 needs 3 reads and 2 are left: it is left; the group of 2 fits.
    expect(port.calls).toEqual([at("/pair/a"), at("/pair/b")]);
    expect(result.groups.find((g) => g.key === "/pair/:slug")?.verified).toBe(true);
    expect(result.groups.find((g) => g.key === "/shop/:slug")?.verified).toBe(false);
    expect(result.unverified).toBe(1);
  });

  it("stops asking the browser when the time for it is gone, and checks with what it read", async () => {
    let clock = 0;
    const port = fakeRendered(
      Object.fromEntries(["a", "b", "c"].map((n) => [at(`/shop/${n}`), drawn(`/shop/${n}`, TEAM)])),
      {
        onGet: () => {
          clock += 100;
        },
      },
    );
    const session = createRenderSession(port, { totalMs: 150, now: () => clock });
    const fake = createMemoryHttp(new Map() as Site, ORIGIN);
    const trace: SearchTrace = {
      digests: new Map(Object.entries(SHELLS).map(([p, b]) => [at(p), digestOf(b)])),
      languages: new Set(),
      scripted: true,
      rendered: new Set(),
    };
    const result = await inspectTemplates({
      http: fake.http,
      origin: ORIGIN,
      entry: at("/"),
      pages: THREE,
      trace,
      signal: never,
      render: session,
    });
    // The third page is left, and the group is checked with the two that were read.
    expect(port.calls).toHaveLength(2);
    expect(result.groups[0]?.verified).toBe(true);
    expect(result.groups[0]?.samples).toHaveLength(2);
  });
});

describe("inspectTemplates: when the browser is not for this site", () => {
  it("does not use it for a site whose text has its links, and reads the text as it did", async () => {
    const port = fakeRendered({});
    const { result, fake } = await run({
      pages: THREE,
      port,
      scripted: false,
      staticSite: { "/shop/a": doc(TEAM), "/shop/b": doc(TEAM), "/shop/c": doc(JOBS) },
    });
    expect(port.calls).toEqual([]);
    expect(fake.paths().sort()).toEqual(["/shop/a", "/shop/b", "/shop/c"]);
    expect(result.groups).toHaveLength(2);
  });

  it("reads the text as it did when there is no browser, whatever the site", async () => {
    const port = fakeRendered({});
    const { result, fake } = await run({
      pages: THREE,
      port,
      withoutSession: true,
      staticSite: { "/shop/a": doc(SHELL), "/shop/b": doc(SHELL), "/shop/c": doc(SHELL) },
    });
    expect(port.calls).toEqual([]);
    expect(fake.paths()).toHaveLength(3);
    expect(keys(result)).toEqual(["/shop/:slug"]);
  });
});

describe("inspectTemplates: the language of the pages that the browser drew", () => {
  it("is learned from them, and the groups are made again with no page read twice", async () => {
    const pages = ["/", "/fr/about", "/fr/pricing", "/ai/about", "/ai/pricing"].map((p) =>
      found(p),
    );
    const port = fakeRendered({
      [at("/fr/about")]: drawn("/fr/about", TEAM, "fr"),
      [at("/fr/pricing")]: drawn("/fr/pricing", JOBS, "fr"),
      [at("/ai/about")]: drawn("/ai/about", TEAM, "en"),
      [at("/ai/pricing")]: drawn("/ai/pricing", TEAM),
    });
    const { result } = await run({
      pages,
      port,
      languages: ["en"],
      staticDigests: Object.fromEntries(pages.map((p) => [p.url.slice(ORIGIN.length), SHELL])),
    });
    expect(keys(result)).toContain("/fr/about");
    expect(keys(result)).toContain("/fr/pricing");
    expect(keys(result)).toContain("/ai/:slug");
    expect(new Set(port.calls).size).toBe(port.calls.length);
  });
});

describe("inspectTemplates: the cancel", () => {
  it("stops with CANCELLED when it is aborted while the browser reads", async () => {
    const controller = new AbortController();
    const port = fakeRendered(
      { [at("/shop/a")]: drawn("/shop/a", TEAM) },
      { onGet: () => controller.abort() },
    );
    await expect(
      run({ pages: THREE, port, staticDigests: SHELLS, signal: controller.signal }),
    ).rejects.toMatchObject({ code: "CANCELLED" });
  });
});
