import { describe, expect, it, vi } from "vitest";
import type { FoundPage, SearchTrace } from "../src/find-pages.js";
import { SKELETON_FETCH_CAP, inspectTemplates } from "../src/inspect.js";
import { digestOf } from "../src/skeleton.js";
import { never } from "./support/errors.js";
import { ORIGIN, createMemoryHttp, type MemoryOptions } from "./support/memory-http.js";
import type { Page, Site } from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const TEAM =
  "<header><nav></nav></header><main><section><ul><li><img src=a><h2>n</h2></li></ul></section></main><footer></footer>";
const JOBS =
  "<header><nav></nav></header><main><form><label><input></label><select></select><button>go</button></form></main><footer></footer>";
const POST =
  "<header><nav></nav></header><main><article><h1>t</h1></article></main><footer></footer>";

const doc = (body: string, lang?: string): Page => ({
  body: `<!doctype html><html${lang === undefined ? "" : ` lang="${lang}"`}><body>${body}</body></html>`,
});
const found = (path: string, inLinks = 0, inSitemap = true): FoundPage => ({
  url: ORIGIN + path,
  templatePattern: "unused",
  inLinks,
  inSitemap,
});

interface Setup {
  readonly site: Record<string, Page>;
  readonly pages: readonly FoundPage[];
  readonly entry?: string;
  readonly languages?: readonly string[];
  readonly known?: Record<string, string>;
  readonly memory?: MemoryOptions;
  readonly signal?: AbortSignal;
}

async function run(setup: Setup) {
  const fake = createMemoryHttp(new Map(Object.entries(setup.site)) as Site, ORIGIN, setup.memory);
  const trace: SearchTrace = {
    digests: new Map(
      Object.entries(setup.known ?? {}).map(([path, body]) => [ORIGIN + path, digestOf(body)]),
    ),
    languages: new Set(setup.languages ?? []),
  };
  const result = await inspectTemplates({
    http: fake.http,
    origin: ORIGIN,
    entry: setup.entry ?? `${ORIGIN}/`,
    pages: setup.pages,
    trace,
    signal: setup.signal ?? never,
  });
  return { result, fake, trace };
}

const keys = (groups: readonly { key: string }[]): string[] => groups.map((g) => g.key);
const paths = (urls: readonly string[]): string[] => urls.map((url) => url.slice(ORIGIN.length));

describe("inspectTemplates: a template that is one", () => {
  const site = Object.fromEntries(
    ["a", "b", "c", "d", "e"].map((name) => [`/blog/${name}`, doc(POST, "en")]),
  );
  const pages = Object.keys(site).map((path) => found(path));

  it("stays one group under its pattern, checked", async () => {
    const { result } = await run({ site, pages });
    expect(keys(result.groups)).toEqual(["/blog/:slug"]);
    expect(result.groups[0]?.verified).toBe(true);
    expect(result.groups[0]?.members).toHaveLength(5);
    expect(result.unverified).toBe(0);
  });

  it("reads the first, the middle and the last page of it, and nothing else", async () => {
    const { fake, result } = await run({ site, pages });
    expect(fake.paths().sort()).toEqual(["/blog/a", "/blog/c", "/blog/e"]);
    expect(paths(result.groups[0]?.samples ?? [])).toEqual(["/blog/a", "/blog/c", "/blog/e"]);
  });

  it("asks nothing for a page that the search downloaded already", async () => {
    const { fake } = await run({ site, pages, known: { "/blog/a": POST, "/blog/c": POST } });
    expect(fake.paths()).toEqual(["/blog/e"]);
  });

  it("asks nothing for a group of one page", async () => {
    const { fake, result } = await run({
      site: { "/about": doc(POST), "/pricing": doc(POST) },
      pages: [found("/about"), found("/pricing")],
    });
    expect(fake.paths()).toEqual([]);
    expect(keys(result.groups).sort()).toEqual(["/about", "/pricing"]);
    expect(result.groups.every((g) => g.verified)).toBe(true);
    expect(result.unverified).toBe(0);
  });
});

describe("inspectTemplates: a pattern that holds two templates", () => {
  const site: Record<string, Page> = {
    "/company/team": doc(TEAM),
    "/company/about": doc(TEAM),
    "/company/careers": doc(JOBS),
  };
  const pages = [
    found("/company/team", 3),
    found("/company/about", 2),
    found("/company/careers", 1),
  ];

  it("splits it in groups with a key made of the pattern and the name of the skeleton", async () => {
    const { result } = await run({ site, pages });
    expect(result.groups).toHaveLength(2);
    for (const group of result.groups) expect(group.key).toMatch(/^\/company\/:slug#[0-9a-f]{8}$/);
    expect(new Set(keys(result.groups)).size).toBe(2);
    expect(result.groups.every((g) => g.verified)).toBe(true);
  });

  it("puts the pages with the same structure together, the most linked one first", async () => {
    const { result } = await run({ site, pages });
    const [first, second] = result.groups;
    expect(paths(first?.members.map((m) => m.url) ?? [])).toEqual([
      "/company/team",
      "/company/about",
    ]);
    expect(paths(second?.members.map((m) => m.url) ?? [])).toEqual(["/company/careers"]);
  });

  it("gives the same key to the same structure on another run, and another to another structure", async () => {
    const first = await run({ site, pages });
    const second = await run({ site, pages: [...pages].reverse() });
    expect(keys(second.result.groups)).toEqual(keys(first.result.groups));
    const other = await run({
      site: { ...site, "/company/careers": doc("<main><table><tr><td>x</td></tr></table></main>") },
      pages,
    });
    expect(keys(other.result.groups)[1]).not.toBe(keys(first.result.groups)[1]);
    expect(keys(other.result.groups)[0]).toBe(keys(first.result.groups)[0]);
  });

  it("maps every page to the key of its group", async () => {
    const { result } = await run({ site, pages });
    expect(result.keyOf.get(`${ORIGIN}/company/team`)).toBe(result.groups[0]?.key);
    expect(result.keyOf.get(`${ORIGIN}/company/about`)).toBe(result.groups[0]?.key);
    expect(result.keyOf.get(`${ORIGIN}/company/careers`)).toBe(result.groups[1]?.key);
    expect(result.keyOf.size).toBe(3);
  });

  it("puts a page that was not read with the group of the best linked page", async () => {
    const many: Record<string, Page> = {};
    const list: FoundPage[] = [];
    for (let n = 0; n < 9; n += 1) {
      many[`/company/t${String(n)}`] = doc(n === 8 ? JOBS : TEAM);
      list.push(found(`/company/t${String(n)}`, 9 - n));
    }
    const { result, fake } = await run({ site: many, pages: list });
    expect(fake.paths()).toHaveLength(3); // the first, the middle and the last, of nine
    const team = result.groups.find((g) => g.members.some((m) => m.url.endsWith("/t0")));
    expect(team?.members).toHaveLength(8);
    expect(
      result.groups.find((g) => g.members.some((m) => m.url.endsWith("/t8")))?.members,
    ).toHaveLength(1);
  });

  it("does not split what differs by the number of items", async () => {
    const list = (count: number): string =>
      `<main><aside><ul>${"<li><a href='/'>x</a></li>".repeat(count)}</ul></aside></main>`;
    const { result } = await run({
      site: { "/docs/a": doc(list(3)), "/docs/b": doc(list(18)), "/docs/c": doc(list(7)) },
      pages: [found("/docs/a"), found("/docs/b"), found("/docs/c")],
    });
    expect(keys(result.groups)).toEqual(["/docs/:slug"]);
  });
});

describe("inspectTemplates: a group that cannot be checked", () => {
  it("is left whole, under its pattern, when a page of a pair does not answer", async () => {
    const { result } = await run({
      site: { "/shop/a": doc(TEAM) },
      pages: [found("/shop/a"), found("/shop/b")],
    });
    expect(keys(result.groups)).toEqual(["/shop/:slug"]);
    expect(result.groups[0]?.verified).toBe(false);
    expect(result.groups[0]?.samples).toEqual([`${ORIGIN}/shop/a`]);
    expect(result.unverified).toBe(1);
  });

  it("is left whole when what answers is not a page", async () => {
    const { result } = await run({
      site: {
        "/f/a": { type: "application/pdf", body: "x" },
        "/f/b": { type: "application/pdf", body: "x" },
      },
      pages: [found("/f/a"), found("/f/b")],
    });
    expect(result.groups[0]?.verified).toBe(false);
  });

  it("is left whole when the pages that are read were cut: a part of a page is not its structure", async () => {
    const { result } = await run({
      site: {
        "/shop/a": { ...doc(TEAM), truncated: true },
        "/shop/b": { ...doc(JOBS), truncated: true },
      },
      pages: [found("/shop/a"), found("/shop/b")],
    });
    expect(keys(result.groups)).toEqual(["/shop/:slug"]);
    expect(result.groups[0]?.verified).toBe(false);
    expect(result.unverified).toBe(1);
  });

  it("still divides with the pages that were not cut, and does not count the cut one", async () => {
    const { result } = await run({
      site: {
        "/shop/a": doc(TEAM),
        "/shop/b": doc(JOBS),
        "/shop/c": { ...doc(POST), truncated: true },
      },
      pages: [found("/shop/a", 3), found("/shop/b", 2), found("/shop/c", 1)],
    });
    expect(result.groups).toHaveLength(2);
    expect(result.groups.every((g) => g.verified)).toBe(true);
    expect(result.keyOf.get(`${ORIGIN}/shop/c`)).toBe(result.keyOf.get(`${ORIGIN}/shop/a`));
  });

  it("does not ask again for a page that did not answer, in the next round", async () => {
    const { fake } = await run({
      site: {
        "/": doc(POST, "en"),
        "/fr/a": doc(POST, "fr"),
        "/fr/b": doc(POST, "fr"),
        "/fr/blog/x": doc(POST, "fr"),
        "/fr/blog/y": { status: 404, body: "" },
      },
      pages: [found("/"), found("/fr/a"), found("/fr/b"), found("/fr/blog/x"), found("/fr/blog/y")],
      languages: ["en"],
    });
    expect(fake.paths().filter((p) => p === "/fr/blog/y")).toHaveLength(1);
  });
});

describe("inspectTemplates: the number of pages it reads", () => {
  const groupsOf = (
    count: number,
    size: number,
  ): { site: Record<string, Page>; pages: FoundPage[] } => {
    const site: Record<string, Page> = {};
    const pages: FoundPage[] = [];
    for (let g = 0; g < count; g += 1) {
      for (let n = 0; n < size; n += 1) {
        const path = `/s${String(g).padStart(3, "0")}/p${String(n)}`;
        site[path] = doc(POST);
        pages.push(found(path));
      }
    }
    return { site, pages };
  };

  it("is 60 at most, and a group is read whole or not at all", async () => {
    const { site, pages } = groupsOf(25, 3); // 25 groups of 3 pages, 75 to read
    const { result, fake } = await run({ site, pages });
    expect(SKELETON_FETCH_CAP).toBe(60);
    expect(fake.paths()).toHaveLength(60);
    expect(result.groups.filter((g) => g.verified)).toHaveLength(20);
    expect(result.unverified).toBe(5);
  });

  it("reads the larger groups first, and by key among equals, whatever the order of the pages", async () => {
    const small = groupsOf(30, 2); // 60 reads on its own
    const big: Record<string, Page> = {};
    const bigPages: FoundPage[] = [];
    for (let n = 0; n < 4; n += 1) {
      big[`/zbig/p${String(n)}`] = doc(POST);
      bigPages.push(found(`/zbig/p${String(n)}`));
    }
    const site = { ...small.site, ...big };
    const forward = await run({ site, pages: [...small.pages, ...bigPages] });
    const backward = await run({ site, pages: [...small.pages, ...bigPages].reverse() });
    expect(forward.fake.paths()).toContain("/zbig/p0");
    expect(forward.fake.paths().sort()).toEqual(backward.fake.paths().sort());
    expect(forward.fake.paths()).toHaveLength(59); // 3 for the big one, 56 for 28 of the 30 small ones
    expect(forward.result.unverified).toBe(2);
  });

  it("does not spend any on a page that is already known, so more groups are read", async () => {
    const { site, pages } = groupsOf(25, 3);
    const known: Record<string, string> = {};
    for (const page of pages.slice(0, 15)) known[page.url.slice(ORIGIN.length)] = POST;
    const { result, fake } = await run({ site, pages, known });
    expect(fake.paths().length).toBeLessThanOrEqual(60);
    expect(result.unverified).toBe(0);
  });

  it("goes on to a group that costs less when one does not fit, so what is left is used", async () => {
    const site: Record<string, Page> = {};
    const pages: FoundPage[] = [];
    const known: Record<string, string> = {};
    for (let g = 0; g < 20; g += 1) {
      for (let n = 0; n < 5; n += 1) {
        const path = `/a${String(g).padStart(2, "0")}/p${String(n)}`;
        site[path] = doc(POST);
        pages.push(found(path));
        if (g === 19 && n < 3 && n !== 1) known[path] = POST; // two of the three it reads are known already
      }
    }
    for (let n = 0; n < 4; n += 1) {
      site[`/x/p${String(n)}`] = doc(POST);
      pages.push(found(`/x/p${String(n)}`));
    }
    for (let n = 0; n < 2; n += 1) {
      site[`/y/p${String(n)}`] = doc(POST);
      pages.push(found(`/y/p${String(n)}`));
    }
    known["/y/p0"] = POST;
    const { result, fake } = await run({ site, pages, known });
    // 19 groups of 3 reads, one of 1, the group of 4 does not fit (3 > 2 left), the group of 2 needs 1 and is read.
    expect(fake.paths()).toHaveLength(59);
    expect(fake.paths()).toContain("/y/p1");
    expect(result.groups.find((g) => g.key === "/y/:slug")?.verified).toBe(true);
    expect(result.groups.find((g) => g.key === "/x/:slug")?.verified).toBe(false);
  });

  it("never has more than 4 requests at the same time", async () => {
    const { site, pages } = groupsOf(10, 3);
    const { fake } = await run({ site, pages });
    expect(fake.peak()).toBeLessThanOrEqual(4);
  });

  it("gives the same answer whatever the answer that arrives first", async () => {
    const { site, pages } = groupsOf(6, 3);
    const slow = await run({
      site,
      pages,
      memory: { latency: (url) => (url.endsWith("p0") ? 15 : 1) },
    });
    const fast = await run({
      site,
      pages,
      memory: { latency: (url) => (url.endsWith("p2") ? 15 : 1) },
    });
    expect(keys(slow.result.groups)).toEqual(keys(fast.result.groups));
  });
});

describe("inspectTemplates: a folder that is a language that no page declares", () => {
  const site: Record<string, Page> = {
    "/": doc(POST, "en"),
    "/fr/about": doc(POST, "fr"),
    "/fr/pricing": doc(TEAM, "fr"),
    "/ai/about": doc(POST, "en"),
    "/ai/pricing": doc(POST),
  };
  const pages = Object.keys(site).map((path) => found(path, path === "/" ? 0 : 1));

  it("is learned from the language of the pages under it: /fr/ pages stay apart, /ai/ pages are one template", async () => {
    const { result, trace } = await run({ site, pages, languages: ["en"] });
    const all = keys(result.groups);
    expect(all).toContain("/fr/about");
    expect(all).toContain("/fr/pricing");
    expect(all).toContain("/ai/:slug");
    expect(all).not.toContain("/fr/:slug");
    expect(trace.languages.has("fr")).toBe(true);
    expect(trace.languages.has("ai")).toBe(false);
  });

  it("asks for nothing but the pages that it reads for their skeleton", async () => {
    const { fake } = await run({ site, pages, languages: ["en"] });
    expect(fake.paths().sort()).toEqual(["/ai/about", "/ai/pricing", "/fr/about", "/fr/pricing"]);
  });

  it("makes the groups again with the languages, and does not read a page twice", async () => {
    const more: Record<string, Page> = {
      ...site,
      "/fr/blog/a": doc(POST, "fr"),
      "/fr/blog/b": doc(POST, "fr"),
    };
    const { result, fake } = await run({
      site: more,
      pages: Object.keys(more).map((path) => found(path)),
      languages: ["en"],
    });
    expect(keys(result.groups)).toContain("/fr/blog/:slug");
    expect(fake.paths().filter((p) => p.startsWith("/fr/blog"))).toHaveLength(2);
    expect(result.groups.find((g) => g.key === "/fr/blog/:slug")?.verified).toBe(true);
  });

  it("does nothing about languages for a site that declares none", async () => {
    const { result, trace } = await run({ site, pages, languages: [] });
    expect(trace.languages.size).toBe(0);
    expect(keys(result.groups)).toContain("/ai/about");
  });
});

describe("inspectTemplates: the entry and the cancel", () => {
  it("makes the entry the page of its group", async () => {
    const { result } = await run({
      site: { "/blog/a": doc(POST), "/blog/b": doc(POST) },
      pages: [found("/blog/a", 9), found("/blog/b", 0)],
      entry: `${ORIGIN}/blog/b`,
    });
    expect(result.groups[0]?.members[0]?.url).toBe(`${ORIGIN}/blog/b`);
  });

  it("stops with CANCELLED when the signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const { site, pages } = {
      site: { "/b/a": doc(POST), "/b/b": doc(POST) },
      pages: [found("/b/a"), found("/b/b")],
    };
    await expect(run({ site, pages, signal: controller.signal })).rejects.toMatchObject({
      code: "CANCELLED",
    });
  });

  it("stops with CANCELLED when the signal is aborted, also when there is nothing to read", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      run({ site: { "/about": doc(POST) }, pages: [found("/about")], signal: controller.signal }),
    ).rejects.toMatchObject({ code: "CANCELLED" });
  });

  it("stops with CANCELLED when it is aborted while it reads", async () => {
    const controller = new AbortController();
    const site: Record<string, Page> = {};
    const pages: FoundPage[] = [];
    for (let n = 0; n < 12; n += 1) {
      site[`/b/p${String(n)}`] = doc(POST);
      pages.push(found(`/b/p${String(n)}`));
    }
    await expect(
      run({
        site,
        pages,
        signal: controller.signal,
        memory: { onRequest: () => controller.abort() },
      }),
    ).rejects.toMatchObject({ code: "CANCELLED" });
  });
});
