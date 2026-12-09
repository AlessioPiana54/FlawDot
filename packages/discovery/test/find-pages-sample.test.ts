import { describe, expect, it, vi } from "vitest";
import { findPages, type FindPagesOptions } from "../src/find-pages.js";
import { never } from "./support/errors.js";
import { ORIGIN, createMemoryHttp, type MemoryOptions } from "./support/memory-http.js";
import {
  SITE_64,
  changed,
  html,
  loadSiteDir,
  redirect,
  text,
  withOrigin,
  xml,
  type Page,
  type Site,
} from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const SITE = withOrigin(loadSiteDir(SITE_64), ORIGIN);

async function run(
  changes: Record<string, Page | null> = {},
  options: Partial<FindPagesOptions> = {},
  base: Site = SITE,
  memory: MemoryOptions = {},
) {
  const fake = createMemoryHttp(changed(base, changes), ORIGIN, memory);
  const result = await findPages(
    `${ORIGIN}/`,
    { coverage: "site", limit: 20, ...options },
    fake.http,
    never,
  );
  return { result, fake };
}

const inLinks = (result: { pages: { url: string; inLinks: number }[] }, path: string): number =>
  result.pages.find((p) => p.url === ORIGIN + path)?.inLinks ?? -1;
const BASE_PATHS = [
  "/",
  "/robots.txt",
  "/sitemap.xml",
  "/sitemap-pages.xml",
  "/sitemap-content.xml",
];

/** An entry that links to `count` pages in order, a sitemap that lists them all, and pages that link to /target. */
function wide(count: number, extra: Record<string, Page | null> = {}): Record<string, Page | null> {
  const paths = Array.from({ length: count }, (_, n) => `/p${String(n)}`);
  const changes: Record<string, Page | null> = {
    "/": html(paths.map((p) => `<a href="${p}">x</a>`).join("")),
    "/robots.txt": null,
    "/sitemap.xml": xml(
      `<urlset>${[...paths, "/target"].map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join("")}</urlset>`,
    ),
    "/target": html(""),
  };
  for (const p of paths) changes[p] = html(`<a href="/target">t</a>`);
  return { ...changes, ...extra };
}
const NOTHING = new Map() as Site;

describe("findPages: countInLinks, with a sitemap that gives the limit or more", () => {
  it("is off by default: no page is downloaded and only the entry counts", async () => {
    const { result, fake } = await run();
    expect(fake.paths()).toEqual(BASE_PATHS);
    expect(inLinks(result, "/")).toBe(0);
    expect(inLinks(result, "/pricing")).toBe(1); // from the entry only
  });

  it("downloads the pages of the first level to count who links to whom", async () => {
    const { result, fake } = await run({}, { countInLinks: true });
    const asked = fake.paths().filter((p) => !BASE_PATHS.includes(p));
    expect(asked.sort()).toEqual(
      ["/pricing", "/about", "/contact", "/blog", "/products", "/docs/getting-started"].sort(),
    );
    expect(inLinks(result, "/")).toBe(6); // the six pages link back to the entry
    expect(inLinks(result, "/blog/post-3")).toBe(1); // from the blog
  });

  it("does not ask the entry again, though the pages that it leads to link back to it", async () => {
    const { fake } = await run({}, { countInLinks: true });
    expect(fake.paths().filter((p) => p === "/")).toHaveLength(1);
  });

  it("counts a page once when two links of the sample lead to it through a redirect", async () => {
    const changes = wide(3, {
      "/p0": redirect(`${ORIGIN}/hub`),
      "/p1": redirect(`${ORIGIN}/hub`),
      "/hub": html('<a href="/target">t</a>'),
    });
    const { result } = await run(changes, { countInLinks: true, limit: 3 }, NOTHING);
    expect(inLinks(result, "/target")).toBe(2); // /hub (once), and /p2
  });

  it("does not count a page for a link to itself, also when it was reached through a redirect", async () => {
    const changes = wide(3, {
      "/p0": redirect(`${ORIGIN}/hub`),
      "/hub": html('<a href="/hub">me</a><a href="/target">t</a>'),
      "/sitemap.xml": xml(
        `<urlset>${["/p0", "/p1", "/p2", "/hub"].map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join("")}</urlset>`,
      ),
    });
    const { result } = await run(changes, { countInLinks: true, limit: 3 }, NOTHING);
    expect(inLinks(result, "/hub")).toBe(0);
  });

  it("does not count a page for a link to itself", async () => {
    const changes = wide(3, { "/p0": html('<a href="/p0">me</a><a href="/target">t</a>') });
    const { result } = await run(changes, { countInLinks: true, limit: 3 }, NOTHING);
    expect(inLinks(result, "/p0")).toBe(1); // from the entry only
  });

  it("changes nothing but the number of links: the same pages, the same total, the same notes", async () => {
    const off = await run();
    const on = await run({}, { countInLinks: true });
    expect(on.result.pages.map((p) => p.url).sort()).toEqual(
      off.result.pages.map((p) => p.url).sort(),
    );
    expect(on.result.totalFound).toBe(off.result.totalFound);
    expect(on.result.notes).toEqual(off.result.notes);
    const facts = (r: typeof on.result) =>
      r.pages
        .map((p) => ({ url: p.url, template: p.templatePattern, inSitemap: p.inSitemap }))
        .sort((a, b) => (a.url < b.url ? -1 : 1));
    expect(facts(on.result)).toEqual(facts(off.result));
  });

  it("downloads at most 20 pages, the first 20 in the order of the entry page", async () => {
    const { result, fake } = await run(wide(30), { countInLinks: true }, NOTHING);
    const asked = fake.paths().filter((p) => p.startsWith("/p"));
    expect(asked).toHaveLength(20);
    expect(asked).toContain("/p0");
    expect(asked).toContain("/p19");
    expect(asked).not.toContain("/p20");
    expect(inLinks(result, "/target")).toBe(20);
  });

  it("does not depend on which answer comes first", async () => {
    const slow = await run(wide(10), { countInLinks: true, limit: 5 }, NOTHING, {
      latency: (url) => (url.endsWith("/p2") ? 25 : 1),
    });
    const fast = await run(wide(10), { countInLinks: true, limit: 5 }, NOTHING, {
      latency: (url) => (url.endsWith("/p7") ? 25 : 1),
    });
    expect(slow.fake.answered.indexOf(`${ORIGIN}/p2`)).toBeGreaterThan(
      fast.fake.answered.indexOf(`${ORIGIN}/p2`),
    );
    expect(slow.result.pages.map((p) => [p.url, p.inLinks])).toEqual(
      fast.result.pages.map((p) => [p.url, p.inLinks]),
    );
  });

  it("does not add a page that the pages link to and the sitemap does not list", async () => {
    const changes = wide(3, { "/p0": html(`<a href="/target">t</a><a href="/surprise">s</a>`) });
    const { result } = await run(changes, { countInLinks: true, limit: 3 }, NOTHING);
    expect(result.pages.map((p) => p.url)).not.toContain(`${ORIGIN}/surprise`);
    expect(result.notes.map((n) => n.code)).not.toContain("crawl_capped");
  });

  it("leaves a page that does not answer, or redirects, where it was", async () => {
    const changes = wide(6, {
      "/p1": null,
      "/p2": redirect(`${ORIGIN}/target`),
      "/p3": text("not a page"),
    });
    const off = await run(changes, { limit: 5 }, NOTHING);
    const on = await run(changes, { countInLinks: true, limit: 5 }, NOTHING);
    expect(on.result.pages.map((p) => p.url).sort()).toEqual(
      off.result.pages.map((p) => p.url).sort(),
    );
    expect(on.result.pages.map((p) => p.url)).toContain(`${ORIGIN}/p1`);
    expect(on.result.pages.map((p) => p.url)).toContain(`${ORIGIN}/p2`);
    expect(on.result.notes.map((n) => n.code)).not.toContain("pages_unreadable");
    expect(inLinks(on.result, "/target")).toBe(3); // /p0, /p4 and /p5; the others gave no links
  });

  it("does not download what the robots.txt disallows when it is respected", async () => {
    const { fake } = await run({}, { countInLinks: true, respectRobots: true });
    expect(fake.paths()).not.toContain("/docs/getting-started");
    expect(fake.paths()).toContain("/pricing");
  });

  it("does nothing when the links are followed anyway: the sitemaps gave fewer pages than the limit", async () => {
    const on = await run({}, { countInLinks: true, limit: 100 });
    const off = await run({}, { limit: 100 });
    expect(on.fake.paths()).toEqual(off.fake.paths());
    expect(on.result.pages.map((p) => [p.url, p.inLinks])).toEqual(
      off.result.pages.map((p) => [p.url, p.inLinks]),
    );
  });

  it("does nothing for a single page", async () => {
    const { fake } = await run({}, { countInLinks: true, coverage: "page" });
    expect(fake.paths()).toEqual(["/"]);
  });

  it("does nothing when the entry page answers with an error", async () => {
    const { fake } = await run({ "/": { status: 500, body: "" } }, { countInLinks: true });
    expect(fake.paths()).toEqual(BASE_PATHS);
  });

  it("reads the languages of the pages that it downloaded", async () => {
    const page = (lang: string): Page => ({
      body: `<!doctype html><html lang="${lang}"><body></body></html>`,
    });
    const listed = ["/en/a", "/it/a", "/ai/a", "/ai/b"];
    const changes: Record<string, Page | null> = {
      "/": html(listed.map((p) => `<a href="${p}">x</a>`).join("")),
      "/robots.txt": null,
      "/sitemap.xml": xml(
        `<urlset>${listed.map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join("")}</urlset>`,
      ),
      "/en/a": page("en"),
      "/it/a": page("it"),
      "/ai/a": html(""),
      "/ai/b": html(""),
    };
    const pattern = (r: Awaited<ReturnType<typeof run>>) =>
      r.result.pages.find((p) => p.url === `${ORIGIN}/ai/a`)?.templatePattern;
    const off = await run(changes, { limit: 4 }, NOTHING);
    const on = await run(changes, { limit: 4, countInLinks: true }, NOTHING);
    expect(pattern(off)).toBe("/ai/a"); // no language is said: two letters are a language
    expect(pattern(on)).toBe("/ai/:slug");
  });

  it("stays off with false", async () => {
    const { fake } = await run({}, { countInLinks: false });
    expect(fake.paths()).toEqual(BASE_PATHS);
  });
});
