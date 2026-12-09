import type { AiMode, DiscoverOptions } from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import { createUrlDiscovery } from "../src/discover.js";
import { never } from "./support/errors.js";
import { ORIGIN, createMemoryHttp, type MemoryOptions } from "./support/memory-http.js";
import {
  SITE_64,
  changed,
  loadSiteDir,
  withOrigin,
  xml,
  type Page,
  type Site,
} from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const SITE = withOrigin(loadSiteDir(SITE_64), ORIGIN);
const accurate: AiMode = { kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" };
const POST = "<header><nav></nav></header><main><article><h1>t</h1></article></main>";
const TEAM =
  "<header><nav></nav></header><main><section><ul><li><h2>n</h2></li></ul></section></main>";
const JOBS =
  "<header><nav></nav></header><main><form><label><input></label><button>go</button></form></main>";
const doc = (body: string, lang?: string): Page => ({
  body: `<!doctype html><html${lang === undefined ? "" : ` lang="${lang}"`}><body>${body}</body></html>`,
});

async function discover(
  changes: Record<string, Page | null> = {},
  options: Partial<DiscoverOptions> = {},
  memory: MemoryOptions = {},
  signal: AbortSignal = never as AbortSignal,
) {
  const fake = createMemoryHttp(changed(SITE as Site, changes), ORIGIN, memory);
  const result = await createUrlDiscovery({ http: fake.http }).discover(
    `${ORIGIN}/`,
    { coverage: "site", viewports: ["desktop", "mobile"], ai: accurate, limit: 20, ...options },
    signal,
  );
  return { result, fake };
}

const rel = (url: string): string => url.slice(ORIGIN.length);
const option = (result: Awaited<ReturnType<typeof discover>>["result"], id: string) =>
  result.options.find((o) => o.id === id);

describe("createUrlDiscovery: the site of 64 pages", () => {
  it("finds 9 templates, none divided", async () => {
    const { result } = await discover();
    expect(result.totalFound).toBe(64);
    expect(result.groups.map((g) => g.templateKey).sort()).toEqual(
      [
        "/",
        "/about",
        "/blog",
        "/blog/:slug",
        "/contact",
        "/docs/:slug",
        "/pricing",
        "/products",
        "/products/:id",
      ].sort(),
    );
    expect(result.groups.reduce((sum, g) => sum + g.size, 0)).toBe(64);
  });

  it("gives the recommended option first, with a page for each template", async () => {
    const { result } = await discover();
    expect(result.options.map((o) => o.id)).toEqual(["recommended", "all"]);
    const recommended = option(result, "recommended");
    expect(recommended?.isRecommended).toBe(true);
    expect(recommended?.pages).toHaveLength(9);
    expect(new Set(recommended?.pages.map((p) => p.templateKey)).size).toBe(9);
    expect(rel(recommended?.pages[0]?.url ?? "")).toBe("/");
    const blog = recommended?.pages.find((p) => p.templateKey === "/blog/:slug");
    expect(blog?.templateSize).toBe(18);
    expect(recommended?.pages.find((p) => p.templateKey === "/pricing")?.templateSize).toBe(1);
  });

  it("gives the all option the pages up to the limit, a page for each template first", async () => {
    const { result } = await discover();
    const all = option(result, "all");
    expect(all?.isRecommended).toBe(false);
    expect(all?.pages).toHaveLength(20);
    const recommended = option(result, "recommended");
    expect(all?.pages.slice(0, 9).map((p) => p.url)).toEqual(recommended?.pages.map((p) => p.url));
    expect(new Set(all?.pages.map((p) => p.url)).size).toBe(20);
  });

  it("gives each page of the all option the size of its template", async () => {
    const { result } = await discover();
    const all = option(result, "all");
    const sizes = new Map(all?.pages.map((p) => [p.templateKey, p.templateSize]));
    expect(sizes.get("/blog/:slug")).toBe(18);
    expect(sizes.get("/products/:id")).toBe(22);
    const inBlog = all?.pages.filter((p) => p.templateKey === "/blog/:slug") ?? [];
    expect(inBlog.length).toBeGreaterThan(1);
    expect(inBlog.every((p) => p.templateSize === 18)).toBe(true);
  });

  it("estimates as the prototype does: 9 pages in 2 viewports are 18 captures, about 4 minutes and $0.60", async () => {
    const { result } = await discover();
    const recommended = option(result, "recommended");
    expect(recommended?.captures).toBe(18);
    expect(recommended?.minutes).toBe(4);
    expect(recommended?.costUsd).toBeCloseTo(0.5994, 6);
    const all = option(result, "all");
    expect(all?.captures).toBe(40);
    expect(all?.minutes).toBe(9);
    expect(all?.costUsd).toBeCloseTo(1.332, 6);
  });

  it("has no cost without an API key or with Claude Code, and a twentieth of it for the economy level", async () => {
    for (const ai of [{ kind: "none" }, { kind: "subscription" }] as AiMode[]) {
      const { result } = await discover({}, { ai });
      expect(result.options.map((o) => o.costUsd)).toEqual([null, null]);
      expect(option(result, "recommended")?.minutes).toBe(4);
    }
    const economy = await discover(
      {},
      { ai: { kind: "byok", model: "claude-haiku-5-5", tier: "economy" } },
    );
    expect(option(economy.result, "recommended")?.costUsd).toBeCloseTo(0.5994 / 20, 6);
  });

  it("counts the captures with the viewports that were asked", async () => {
    const { result } = await discover({}, { viewports: ["desktop"] });
    expect(option(result, "recommended")?.captures).toBe(9);
    expect(option(result, "recommended")?.minutes).toBe(2);
  });

  it("reads only 3 pages of each template that has more than one page, and never leaves the site", async () => {
    const { fake } = await discover();
    const base = ["/", "/robots.txt", "/sitemap.xml", "/sitemap-pages.xml", "/sitemap-content.xml"];
    const read = fake.paths().filter((p) => !base.includes(p));
    expect(read).toHaveLength(9);
    expect(fake.outside).toEqual([]);
    expect(fake.peak()).toBeLessThanOrEqual(4);
  });

  it("tells about the robots.txt that disallows pages", async () => {
    const { result } = await discover();
    expect(result.notes?.map((n) => n.code)).toContain("robots_disallow");
    expect(result.notes?.map((n) => n.code)).not.toContain("templates_unverified");
  });

  it("downloads the pages of the first level to count the links, when it is asked to", async () => {
    const { fake } = await discover({}, { countInLinks: true });
    expect(fake.paths()).toContain("/pricing");
    const without = await discover();
    expect(without.fake.paths()).not.toContain("/pricing");
  });

  it("leaves out the pages that the robots.txt disallows when it is asked to", async () => {
    const without = await discover({}, { respectRobots: true });
    expect(without.result.totalFound).toBeLessThan(64);
    expect(without.result.notes?.map((n) => n.code)).toContain("robots_applied");
    expect(without.result.groups.map((g) => g.templateKey)).not.toContain("/docs/:slug");
    expect(option(without.result, "recommended")?.pages).toHaveLength(8);
  });

  it("gives the same answer whatever the answer that arrives first", async () => {
    const slow = await discover({}, {}, { latency: (url) => (url.includes("post-1") ? 15 : 1) });
    const fast = await discover({}, {}, { latency: (url) => (url.includes("post-18") ? 15 : 1) });
    expect(slow.result).toEqual(fast.result);
  });
});

describe("createUrlDiscovery: a page alone", () => {
  it("has one option, the page, asks nothing else, and names its template as a plan of one page does", async () => {
    const { result, fake } = await discover({}, { coverage: "page" });
    expect(fake.paths()).toEqual(["/"]);
    expect(result.options).toHaveLength(1);
    expect(result.options[0]).toMatchObject({
      id: "single",
      isRecommended: true,
      captures: 2,
      minutes: 1,
    });
    expect(result.options[0]?.pages).toEqual([
      { url: `${ORIGIN}/`, templateKey: "/", templateSize: 1 },
    ]);
    expect(result.groups).toEqual([
      { templateKey: "/", size: 1, representative: `${ORIGIN}/`, samples: [`${ORIGIN}/`] },
    ]);
    expect(result.totalFound).toBe(1);
  });

  it("names the template of a page by its path, with no query, as a plan of one page does", async () => {
    const fake = createMemoryHttp(SITE as Site, ORIGIN);
    const result = await createUrlDiscovery({ http: fake.http }).discover(
      `${ORIGIN}/pricing?plan=pro`,
      { coverage: "page", viewports: ["desktop"], ai: { kind: "none" }, limit: 20 },
      never,
    );
    expect(result.options[0]?.pages[0]?.templateKey).toBe("/pricing");
    expect(result.groups[0]?.templateKey).toBe("/pricing");
  });

  it("has no cost for no API key", async () => {
    const { result } = await discover({}, { coverage: "page", ai: { kind: "none" } });
    expect(result.options[0]?.costUsd).toBeNull();
  });
});

describe("createUrlDiscovery: limits and notes", () => {
  it("cuts the recommended option at the limit when there are more templates, and says so", async () => {
    const { result } = await discover({}, { limit: 5 });
    const recommended = option(result, "recommended");
    expect(recommended?.pages).toHaveLength(5);
    expect(rel(recommended?.pages[0]?.url ?? "")).toBe("/");
    const note = result.notes?.find((n) => n.code === "templates_capped");
    expect(note?.count).toBe(4);
    expect(option(result, "all")?.pages).toHaveLength(5);
  });

  it("does not say it when the limit is enough", async () => {
    const { result } = await discover({}, { limit: 9 });
    expect(result.notes?.map((n) => n.code)).not.toContain("templates_capped");
  });

  it("puts the largest templates first when it has to cut", async () => {
    const { result } = await discover({}, { limit: 4 });
    const keys = option(result, "recommended")?.pages.map((p) => p.templateKey);
    expect(keys?.slice(0, 1)).toEqual(["/"]);
    expect(keys).toContain("/products/:id");
    expect(keys).toContain("/blog/:slug");
    expect(keys).toContain("/docs/:slug");
  });

  it("says that templates were not checked when the pages cannot be read for it", async () => {
    const pages = Array.from({ length: 6 }, (_, n) => `/m/p${String(n)}`);
    const { result } = await discover(
      {
        "/robots.txt": null,
        "/sitemap.xml": xml(
          `<urlset>${pages.map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join("")}</urlset>`,
        ),
        // no page answers: the pattern is /m/:slug and it cannot be checked
      },
      { limit: 3 },
    );
    const note = result.notes?.find((n) => n.code === "templates_unverified");
    expect(note?.count).toBe(1);
    expect(result.groups.find((g) => g.templateKey === "/m/:slug")?.samples).toHaveLength(1);
  });

  it("refuses a limit that is not a whole number above zero", async () => {
    await expect(discover({}, { limit: 0 })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("stops with CANCELLED when the signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(discover({}, {}, {}, controller.signal)).rejects.toMatchObject({
      code: "CANCELLED",
    });
  });
});

describe("createUrlDiscovery: a pattern that holds two templates", () => {
  const changes: Record<string, Page | null> = {
    "/robots.txt": null,
    "/sitemap.xml": null,
    "/": doc(
      '<a href="/company/team">t</a><a href="/company/about">a</a><a href="/company/careers">c</a>',
      "en",
    ),
    "/company/team": doc(TEAM, "en"),
    "/company/about": doc(TEAM, "en"),
    "/company/careers": doc(JOBS, "en"),
  };

  it("divides it by the structure of the pages, and does not ask for what the crawl downloaded", async () => {
    const { result, fake } = await discover(changes);
    const keys = result.groups.map((g) => g.templateKey);
    expect(keys).toHaveLength(3);
    expect(keys.filter((k) => /^\/company\/:slug#[0-9a-f]{8}$/.test(k))).toHaveLength(2);
    expect(fake.paths().filter((p) => p.startsWith("/company"))).toHaveLength(3); // the crawl, once
    const recommended = option(result, "recommended");
    expect(recommended?.pages).toHaveLength(3);
    expect(recommended?.pages.map((p) => p.templateSize).sort()).toEqual([1, 1, 2]);
  });
});

describe("createUrlDiscovery: a folder that is a language that no page declares", () => {
  const changes: Record<string, Page | null> = {
    "/robots.txt": null,
    "/": doc(POST, "en"),
    "/fr/about": doc(POST, "fr"),
    "/fr/pricing": doc(TEAM, "fr"),
    "/ai/about": doc(POST, "en"),
    "/ai/pricing": doc(POST),
    "/sitemap.xml": xml(
      `<urlset>${["/", "/fr/about", "/fr/pricing", "/ai/about", "/ai/pricing"]
        .map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`)
        .join("")}</urlset>`,
    ),
  };

  it("keeps the /fr/ pages apart and joins the /ai/ pages, with no request beyond the ones for the structure", async () => {
    const { result, fake } = await discover(changes, { limit: 3 });
    const keys = result.groups.map((g) => g.templateKey);
    expect(keys).toContain("/fr/about");
    expect(keys).toContain("/fr/pricing");
    expect(keys).toContain("/ai/:slug");
    expect(keys).not.toContain("/fr/:slug");
    expect(fake.paths().sort()).toEqual(
      [
        "/",
        "/robots.txt",
        "/sitemap.xml",
        "/fr/about",
        "/fr/pricing",
        "/ai/about",
        "/ai/pricing",
      ].sort(),
    );
  });
});
