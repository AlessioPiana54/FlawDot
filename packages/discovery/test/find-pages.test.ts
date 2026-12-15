import { FlawDotError } from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import { findPages, type FindPagesOptions } from "../src/find-pages.js";
import { CAPS } from "../src/sources.js";
import type { HttpClient } from "../src/http.js";
import { CONCURRENCY } from "../src/pool.js";
import { failure, never } from "./support/errors.js";
import { ORIGIN, createMemoryHttp, type MemoryOptions } from "./support/memory-http.js";
import {
  SITE_64,
  SITE_SPA,
  changed,
  html,
  links,
  loadSiteDir,
  redirect,
  text,
  withOrigin,
  xml,
  type Page,
  type Site,
} from "./support/site.js";

// Tests that read inputs of megabytes, or start servers, are given more than the default 5 s: a runner that is
// busy with other work (the browser tests) can take several times longer, and slow is not what they check.
vi.setConfig({ testTimeout: 30_000 });

const SITE = withOrigin(loadSiteDir(SITE_64), ORIGIN);
const SPA = withOrigin(loadSiteDir(SITE_SPA), ORIGIN);
const NO_SITEMAP = {
  "/sitemap.xml": null,
  "/sitemap-pages.xml": null,
  "/sitemap-content.xml": null,
};

const site = (changes: Record<string, Page | null> = {}, base: Site = SITE): Site =>
  changed(base, changes);

async function run(
  changes: Record<string, Page | null> = {},
  options: Partial<FindPagesOptions> = {},
  base: Site = SITE,
  memory: MemoryOptions = {},
  entry = `${ORIGIN}/`,
) {
  const fake = createMemoryHttp(site(changes, base), ORIGIN, memory);
  const result = await findPages(
    entry,
    { coverage: "site", limit: 20, ...options },
    fake.http,
    never,
  );
  return { result, fake };
}

const urls = (result: { pages: { url: string }[] }): string[] => result.pages.map((p) => p.url);
const codes = (result: { notes: { code: string }[] }): string[] => result.notes.map((n) => n.code);

describe("findPages: the site of 64 pages", () => {
  it("finds all of them, in 9 templates, with the sitemaps", async () => {
    const { result } = await run();

    expect(result.origin).toBe(ORIGIN);
    expect(result.entry).toBe(`${ORIGIN}/`);
    expect(result.totalFound).toBe(64);
    expect(new Set(result.pages.map((p) => p.templatePattern))).toEqual(
      new Set([
        "/",
        "/pricing",
        "/about",
        "/contact",
        "/blog",
        "/blog/:slug",
        "/products",
        "/products/:id",
        "/docs/:slug",
      ]),
    );
    expect(result.pages.filter((p) => p.templatePattern === "/blog/:slug")).toHaveLength(18);
    expect(result.pages.filter((p) => p.templatePattern === "/products/:id")).toHaveLength(22);
    expect(result.pages.filter((p) => p.templatePattern === "/docs/:slug")).toHaveLength(18);
  });

  it("gives each page once: tracking parameters, fragments and slashes are not other pages", async () => {
    const { result } = await run();
    expect(new Set(urls(result)).size).toBe(64);
    expect(urls(result).filter((url) => /[?#]|\/$/.test(url.slice(ORIGIN.length + 1)))).toEqual([]);
    expect(urls(result)).toContain(`${ORIGIN}/pricing`);
    expect(urls(result)).toContain(`${ORIGIN}/about`);
  });

  it("does not take a file, a mail address, a script or another site for a page", async () => {
    const { result } = await run(NO_SITEMAP);
    const all = urls(result).join(" ");
    for (const not of [
      "brochure.pdf",
      "mailto",
      "javascript",
      "other.example",
      "cdn.example.net",
    ]) {
      expect(all).not.toContain(not);
    }
  });

  it("puts the entry first, then the pages that most pages link to, then by address", async () => {
    const { result } = await run(NO_SITEMAP);
    expect(result.pages[0]?.url).toBe(`${ORIGIN}/`);
    const rest = result.pages.slice(1);
    for (let i = 1; i < rest.length; i += 1) {
      const [before, after] = [rest[i - 1], rest[i]];
      if (before === undefined || after === undefined) continue;
      expect(
        before.inLinks > after.inLinks ||
          (before.inLinks === after.inLinks && before.url < after.url),
      ).toBe(true);
    }
  });

  describe("with the sitemaps (an index, two sitemaps, and an address on another site)", () => {
    it("reads the robots.txt, the index and its two children, and nothing else", async () => {
      const { fake } = await run();
      expect(fake.paths()).toEqual([
        "/",
        "/robots.txt",
        "/sitemap.xml",
        "/sitemap-pages.xml",
        "/sitemap-content.xml",
      ]);
      expect(fake.outside).toEqual([]);
    });

    it("marks every page that is in the sitemaps, and says how many addresses were on another site", async () => {
      const { result } = await run();
      expect(result.pages.every((p) => p.inSitemap)).toBe(true);
      expect(result.notes).toContainEqual(
        expect.objectContaining({ code: "sitemap_other_origin", count: 2 }),
      );
    });

    it("does not follow the links when the sitemaps gave enough pages (the limit)", async () => {
      const { fake, result } = await run();
      expect(fake.paths()).not.toContain("/pricing");
      expect(result.pages.find((p) => p.url === `${ORIGIN}/pricing`)?.inLinks).toBe(1); // from the entry page only
    });

    it("says that the robots.txt disallows 18 pages, and keeps them", async () => {
      const { result } = await run();
      expect(result.notes).toContainEqual(
        expect.objectContaining({ code: "robots_disallow", count: 18 }),
      );
      expect(urls(result)).toContain(`${ORIGIN}/docs/api`);
    });
  });

  describe("without a sitemap", () => {
    it("follows the links two levels deep and finds all the pages", async () => {
      const { result, fake } = await run(NO_SITEMAP);
      expect(result.totalFound).toBe(64);
      expect(codes(result)).toContain("no_sitemap");
      // The entry, the robots.txt, the sitemap that is not there, and the six pages linked from the entry.
      expect(fake.paths()).toEqual([
        "/",
        "/robots.txt",
        "/sitemap.xml",
        "/pricing",
        "/about",
        "/contact",
        "/blog",
        "/products",
        "/docs/getting-started",
      ]);
    });

    it("counts the pages that link to a page", async () => {
      const { result } = await run(NO_SITEMAP);
      const inLinks = (path: string) => result.pages.find((p) => p.url === ORIGIN + path)?.inLinks;
      expect(inLinks("/")).toBe(6); // the six pages that were downloaded (the entry does not count for itself)
      expect(inLinks("/blog/post-3")).toBe(1); // from the blog, the only page downloaded that lists it
      expect(inLinks("/docs/api")).toBe(1);
    });

    it("keeps the order whatever page answers first", async () => {
      const slow = await run(NO_SITEMAP, {}, SITE, {
        latency: (url) => (url.endsWith("/blog") ? 20 : 1),
      });
      const fast = await run(NO_SITEMAP, {}, SITE, {
        latency: (url) => (url.endsWith("/pricing") ? 20 : 1),
      });
      const answeredAt = (run: typeof slow, path: string): number =>
        run.fake.answered.indexOf(`${ORIGIN}${path}`);
      expect(answeredAt(slow, "/blog")).toBeGreaterThan(answeredAt(fast, "/blog")); // they did come in another order
      expect(urls(slow.result)).toEqual(urls(fast.result));
      expect(slow.result.pages.map((p) => p.inLinks)).toEqual(
        fast.result.pages.map((p) => p.inLinks),
      );
    });

    it("never has more than 4 requests at the same time, and uses all 4", async () => {
      const many = site({
        ...NO_SITEMAP,
        "/": links(...Array.from({ length: 30 }, (_, n) => `/p${String(n)}`)),
      });
      const fake = createMemoryHttp(many);
      await findPages(`${ORIGIN}/`, { coverage: "site", limit: 20 }, fake.http, never);
      expect(fake.peak()).toBe(CONCURRENCY);
    });
  });

  describe("with the robots.txt asked to be respected", () => {
    it("leaves the pages it disallows out, and does not ask for them", async () => {
      const { result, fake } = await run(NO_SITEMAP, { respectRobots: true });
      expect(result.totalFound).toBe(46);
      expect(urls(result).some((url) => url.includes("/docs/"))).toBe(false);
      expect(fake.paths().some((path) => path.startsWith("/docs/"))).toBe(false);
      expect(result.notes).toContainEqual(
        expect.objectContaining({ code: "robots_applied", count: 1 }),
      );
      expect(codes(result)).not.toContain("robots_disallow");
    });

    it("never leaves the entry out, even when the file disallows everything", async () => {
      const { result } = await run(
        { "/robots.txt": text("User-agent: *\nDisallow: /\n") },
        { respectRobots: true },
      );
      expect(result.pages[0]?.url).toBe(`${ORIGIN}/`);
    });

    it("does not say anything when there is no robots.txt", async () => {
      const { result } = await run({ "/robots.txt": null, ...NO_SITEMAP });
      expect(codes(result)).not.toContain("robots_disallow");
    });
  });
});

describe("findPages: coverage page", () => {
  it("asks for the address and nothing else", async () => {
    const { result, fake } = await run({}, { coverage: "page" });
    expect(fake.paths()).toEqual(["/"]);
    expect(result.pages).toHaveLength(1);
    expect(result).toMatchObject({ entry: `${ORIGIN}/`, totalFound: 1, notes: [] });
    expect(result.pages[0]).toMatchObject({ templatePattern: "/", inLinks: 0, inSitemap: false });
  });

  it("still tells a page that answered with an error", async () => {
    const { result } = await run(
      { "/missing": null },
      { coverage: "page" },
      SITE,
      {},
      `${ORIGIN}/missing`,
    );
    expect(codes(result)).toEqual(["entry_error_status"]);
  });
});

describe("findPages: the address that is given", () => {
  it("takes the page where a redirect on the origin ends", async () => {
    const { result } = await run(
      { "/start": redirect("/en/"), "/en": html("<p>en</p>") },
      { coverage: "page" },
      SITE,
      {},
      `${ORIGIN}/start`,
    );
    expect(result.entry).toBe(`${ORIGIN}/en`);
  });

  it("writes it in the one way: no fragment, no tracking, no slash", async () => {
    const { result } = await run(
      {},
      { coverage: "page" },
      SITE,
      {},
      `${ORIGIN}/about/?utm_source=x#top`,
    );
    expect(result.entry).toBe(`${ORIGIN}/about`);
  });

  it("says where it redirects to when that is another origin, and does not ask there", async () => {
    const fake = createMemoryHttp(site({ "/?token=SECRET": redirect("https://www.site.test/") }));
    const error = await failure(
      findPages(`${ORIGIN}/?token=SECRET`, { coverage: "site", limit: 20 }, fake.http, never),
    );
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).toBe(`${ORIGIN} redirects to https://www.site.test: use that address.`);
    expect(fake.requests).toEqual([`${ORIGIN}/?token=SECRET`]);
  });

  it("does the same for http to https", async () => {
    const fake = createMemoryHttp(site({ "/": redirect("http://site.test/") }));
    const error = await failure(
      findPages(`${ORIGIN}/`, { coverage: "page", limit: 20 }, fake.http, never),
    );
    expect(error.message).toContain("http://site.test");
  });

  it("refuses an address that is not a web page", async () => {
    const error = await failure(
      findPages(
        `${ORIGIN}/data`,
        { coverage: "page", limit: 20 },
        createMemoryHttp(site({ "/data": { type: "application/json", body: "{}" } })).http,
        never,
      ),
    );
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).not.toContain("/data");
  });

  it.each([
    ["javascript:alert(1)"],
    ["ftp://site.test/"],
    ["not an address"],
    ["https://user:pw@site.test/"],
    ["https://site.test/" + "a/".repeat(30)],
  ])("refuses %s before it asks anything", async (address) => {
    const fake = createMemoryHttp(SITE);
    const error = await failure(
      findPages(address, { coverage: "site", limit: 20 }, fake.http, never),
    );
    expect(error.code).toBe("INVALID_INPUT");
    expect(fake.requests).toEqual([]);
  });

  it.each([0, -1, 1.5, Number.NaN])("refuses a limit of %s", async (limit) => {
    const error = await failure(
      findPages(`${ORIGIN}/`, { coverage: "page", limit }, createMemoryHttp(SITE).http, never),
    );
    expect(error.code).toBe("INVALID_INPUT");
  });

  it("passes on UNREACHABLE and TIMEOUT from the first request", async () => {
    for (const code of ["UNREACHABLE", "TIMEOUT"] as const) {
      const http: HttpClient = { get: () => Promise.reject(new FlawDotError(code, "no")) };
      expect(
        (await failure(findPages(`${ORIGIN}/`, { coverage: "site", limit: 20 }, http, never))).code,
      ).toBe(code);
    }
  });

  it("tells an entry that answered with an error, and does not follow its links", async () => {
    const { result, fake } = await run(
      { "/": { status: 503, body: '<a href="/x">x</a>' }, ...NO_SITEMAP },
      {},
      SITE,
      {},
    );
    expect(codes(result)).toContain("entry_error_status");
    expect(fake.paths()).not.toContain("/x");
  });
});

describe("findPages: a page that is larger than what is read", () => {
  it("says how many, counting the entry and the pages that were downloaded", async () => {
    const { result } = await run({
      ...NO_SITEMAP,
      "/": { ...links("/big", "/small"), truncated: true },
      "/big": { ...links(), truncated: true },
      "/small": links(),
    });
    expect(result.notes).toContainEqual(
      expect.objectContaining({ code: "body_truncated", count: 2 }),
    );
  });

  it("says nothing when no page was cut", async () => {
    const { result } = await run({ ...NO_SITEMAP });
    expect(codes(result)).not.toContain("body_truncated");
  });

  it("tells it in page mode too", async () => {
    const { result } = await run({ "/": { ...links(), truncated: true } }, { coverage: "page" });
    expect(codes(result)).toEqual(["body_truncated"]);
  });
});

describe("findPages: what is missing", () => {
  it("a single-page app with no sitemap is the one page, and says so", async () => {
    const { result, fake } = await run({}, {}, SPA);
    expect(urls(result)).toEqual([`${ORIGIN}/`]);
    expect(codes(result)).toEqual(["no_sitemap", "single_page"]);
    expect(fake.paths()).toEqual(["/", "/robots.txt", "/sitemap.xml"]);
  });

  it("a single-page app with a sitemap is the pages of the sitemap, as they cannot be verified", async () => {
    const sitemap = xml(
      `<urlset><url><loc>${ORIGIN}/a</loc></url><url><loc>${ORIGIN}/b</loc></url></urlset>`,
    );
    const { result } = await run({ "/sitemap.xml": sitemap }, {}, SPA);
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/a`, `${ORIGIN}/b`]);
    expect(codes(result)).toEqual([]);
  });

  it("a page that is only linked from the first level is listed and not downloaded", async () => {
    const { result, fake } = await run({
      ...NO_SITEMAP,
      "/": links("/a"),
      "/a": links("/b"),
      "/b": links("/c"),
    });
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/a`, `${ORIGIN}/b`]);
    expect(fake.paths()).not.toContain("/b");
  });
});

describe("findPages: when the links are followed (the limit)", () => {
  const five = xml(
    `<urlset>${Array.from({ length: 5 }, (_, n) => `<url><loc>${ORIGIN}/s${String(n)}</loc></url>`).join("")}</urlset>`,
  );
  const base = {
    "/sitemap.xml": five,
    "/robots.txt": null,
    "/": links("/linked"),
    "/linked": links(),
  };

  it("follows the links when the sitemaps gave fewer pages than the limit", async () => {
    const { fake, result } = await run(base, { limit: 20 });
    expect(fake.paths()).toContain("/linked");
    expect(urls(result)).toContain(`${ORIGIN}/linked`);
  });

  it("does not follow the links when the sitemaps gave as many pages as the limit", async () => {
    const { fake } = await run(base, { limit: 5 });
    expect(fake.paths()).not.toContain("/linked");
  });

  it("does not cut the result to the limit", async () => {
    const { result } = await run({}, { limit: 3 });
    expect(result.totalFound).toBe(64);
  });
});

describe("findPages: the sitemaps", () => {
  it("reads at most 500 addresses, and says so", async () => {
    const big = xml(
      `<urlset>${Array.from({ length: 700 }, (_, n) => `<url><loc>${ORIGIN}/s${String(n)}</loc></url>`).join("")}</urlset>`,
    );
    const { result } = await run({ "/sitemap.xml": big, "/robots.txt": null, "/": links() });
    expect(result.totalFound).toBe(CAPS.sitemapUrls + 1); // the 500 of the sitemap, and the entry, which is not in it
    expect(codes(result)).toContain("sitemap_capped");
  });

  it("reads at most 10 children of an index, and 20 files in all", async () => {
    const children = Array.from(
      { length: 40 },
      (_, n) => `<sitemap><loc>${ORIGIN}/c${String(n)}.xml</loc></sitemap>`,
    ).join("");
    const changes: Record<string, Page> = {
      "/sitemap.xml": xml(`<sitemapindex>${children}</sitemapindex>`),
      "/robots.txt": text(""),
    };
    for (let n = 0; n < 40; n += 1)
      changes[`/c${String(n)}.xml`] = xml(
        `<urlset><url><loc>${ORIGIN}/page${String(n)}</loc></url></urlset>`,
      );
    const { fake } = await run(changes);
    expect(fake.paths().filter((path) => /^\/c\d+\.xml$/.test(path))).toHaveLength(10);
  });

  it("does not follow an index that lists itself, nor an index of indexes", async () => {
    const self = xml(
      `<sitemapindex><sitemap><loc>${ORIGIN}/sitemap.xml</loc></sitemap><sitemap><loc>${ORIGIN}/inner.xml</loc></sitemap></sitemapindex>`,
    );
    const inner = xml(
      `<sitemapindex><sitemap><loc>${ORIGIN}/deep.xml</loc></sitemap></sitemapindex>`,
    );
    const { fake } = await run({ "/sitemap.xml": self, "/inner.xml": inner, "/robots.txt": null });
    expect(fake.paths().filter((p) => p === "/sitemap.xml")).toHaveLength(1);
    expect(fake.paths()).not.toContain("/deep.xml");
  });

  it("reads a compressed sitemap listed by an index", async () => {
    const index = xml(
      `<sitemapindex><sitemap><loc>${ORIGIN}/s.xml.gz</loc></sitemap></sitemapindex>`,
    );
    const { fake } = await run({ "/sitemap.xml": index, "/robots.txt": null });
    expect(fake.paths()).toContain("/s.xml.gz");
  });

  describe("a compressed sitemap", () => {
    // The client gives the text of a file that it has unpacked, so the fake answers with it and the type of the file.
    const gz = (...paths: string[]): Page => ({
      type: "application/gzip",
      body: `<urlset>${paths.map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join("")}</urlset>`,
    });
    const listing = (...children: string[]): Page =>
      xml(
        `<sitemapindex>${children.map((c) => `<sitemap><loc>${ORIGIN}${c}</loc></sitemap>`).join("")}</sitemapindex>`,
      );

    it("gives the pages that it lists, as the pages of a sitemap", async () => {
      const { result } = await run({
        "/sitemap.xml": listing("/pages.xml.gz"),
        "/pages.xml.gz": gz("/g/one", "/g/two", "/g/three"),
        "/robots.txt": null,
      });
      const listed = result.pages.filter((p) => p.url.includes("/g/"));
      expect(listed.map((p) => p.url).sort()).toEqual(
        ["/g/one", "/g/three", "/g/two"].map((p) => `${ORIGIN}${p}`),
      );
      expect(listed.every((p) => p.inSitemap)).toBe(true);
    });

    it("leaves out one that cannot be read, and reads the others", async () => {
      const { result } = await run({
        "/sitemap.xml": listing("/broken.xml.gz", "/good.xml.gz", "/plain.xml"),
        "/broken.xml.gz": { type: "application/gzip", body: "" },
        "/good.xml.gz": gz("/g/good"),
        "/plain.xml": xml(`<urlset><url><loc>${ORIGIN}/g/plain</loc></url></urlset>`),
        "/robots.txt": null,
      });
      const found = urls(result);
      expect(found).toContain(`${ORIGIN}/g/good`);
      expect(found).toContain(`${ORIGIN}/g/plain`);
    });

    it("is read when the robots.txt names it", async () => {
      const { result, fake } = await run({
        "/robots.txt": text(`Sitemap: ${ORIGIN}/all.xml.gz\n`),
        "/all.xml.gz": gz("/g/named"),
      });
      expect(fake.paths()).toContain("/all.xml.gz");
      expect(fake.paths()).not.toContain("/sitemap.xml");
      expect(urls(result)).toContain(`${ORIGIN}/g/named`);
    });

    it("does not leave the origin: a compressed sitemap on another site is only counted", async () => {
      const index = xml(
        `<sitemapindex><sitemap><loc>https://elsewhere.test/s.xml.gz</loc></sitemap></sitemapindex>`,
      );
      const { result, fake } = await run({ "/sitemap.xml": index, "/robots.txt": null });
      expect(fake.outside).toEqual([]);
      expect(codes(result)).toContain("sitemap_other_origin");
    });
  });

  it("takes the page of a single-page app that answers HTML for /sitemap.xml as no sitemap", async () => {
    const { result } = await run({ "/sitemap.xml": html("<div id=app></div>") }, {}, SPA);
    expect(codes(result)).toContain("no_sitemap");
  });

  it("asks for the sitemaps that the robots.txt names, and not /sitemap.xml", async () => {
    const { fake } = await run({
      "/robots.txt": text(`Sitemap: ${ORIGIN}/map.xml`),
      "/map.xml": xml(`<urlset><url><loc>${ORIGIN}/a</loc></url></urlset>`),
    });
    expect(fake.paths()).toContain("/map.xml");
    expect(fake.paths()).not.toContain("/sitemap.xml");
  });
});

describe("findPages: the crawl", () => {
  it("stops at 200 pages, says how many were left out, and downloads fewer pages than that", async () => {
    const hrefs = Array.from({ length: 300 }, (_, n) => `/p${String(n)}`);
    const pages: Record<string, Page | null> = { ...NO_SITEMAP, "/": links(...hrefs) };
    for (const href of hrefs) pages[href] = links(); // they exist and answer
    const { result, fake } = await run(pages);
    expect(result.totalFound).toBe(CAPS.crawlPages);
    expect(result.notes).toContainEqual(
      expect.objectContaining({ code: "crawl_capped", count: 101 }),
    );
    expect(fake.requests.length).toBeLessThanOrEqual(CAPS.crawlPages + 3);
  });

  it("is not caught by a trap of pages that never end", async () => {
    const trap: Record<string, Page | null> = { ...NO_SITEMAP, "/": links("/t/1") };
    for (let n = 1; n <= 400; n += 1)
      trap[`/t/${String(n)}`] = links(`/t/${String(n + 1)}`, `/t/${String(n + 2)}`);
    const { result, fake } = await run(trap);
    expect(result.totalFound).toBeLessThan(10);
    expect(fake.requests.length).toBeLessThan(10);
  });

  it("is not caught by pages that link to each other", async () => {
    const { result } = await run({
      ...NO_SITEMAP,
      "/": links("/a", "/b"),
      "/a": links("/", "/b", "/a"),
      "/b": links("/", "/a", "/b"),
    });
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/a`, `${ORIGIN}/b`]);
  });

  it("leaves out a page that did not answer with a page, and says how many", async () => {
    const { result } = await run({
      ...NO_SITEMAP,
      "/": links("/ok", "/gone", "/error", "/json", "/away"),
      "/ok": links("/x"),
      "/error": { status: 500, body: "" },
      "/json": { type: "application/json", body: "{}" },
      "/away": redirect("https://other.test/"),
    });
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/ok`, `${ORIGIN}/x`]);
    expect(result.notes).toContainEqual(
      expect.objectContaining({ code: "pages_unreadable", count: 4 }),
    );
  });

  it("puts a page where its redirect on the origin ended, with the links to it", async () => {
    const { result } = await run({
      ...NO_SITEMAP,
      "/": links("/old"),
      "/old": redirect("/new"),
      "/new": links("/z"),
    });
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/new`, `${ORIGIN}/z`]);
    expect(result.pages.find((p) => p.url === `${ORIGIN}/new`)?.inLinks).toBe(1);
  });

  it("does not bring a page back under the address that redirected, when a later page links to it", async () => {
    const { result } = await run({
      ...NO_SITEMAP,
      "/": links("/old", "/nav"),
      "/old": redirect("/new"),
      "/new": links(),
      "/nav": links("/old"),
    });
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/nav`, `${ORIGIN}/new`]);
    expect(result.pages.find((p) => p.url === `${ORIGIN}/new`)?.inLinks).toBe(2); // from the entry and from /nav
  });

  it("gives the new address of a page that redirected, also when a sitemap lists the old one", async () => {
    const sitemap = xml(`<urlset><url><loc>${ORIGIN}/old</loc></url></urlset>`);
    const { result } = await run({
      "/sitemap.xml": sitemap,
      "/robots.txt": null,
      "/": links("/old"),
      "/old": redirect("/new"),
      "/new": links(),
    });
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/new`]);
    expect(result.pages.find((p) => p.url === `${ORIGIN}/new`)?.inSitemap).toBe(true);
  });

  it("counts a page that it had no room for once, however many pages link to it", async () => {
    const first = Array.from({ length: CAPS.crawlPages - 1 }, (_, n) => `/p${String(n)}`);
    const beyond = Array.from({ length: 10 }, (_, n) => `/x${String(n)}`);
    const pages: Record<string, Page | null> = { ...NO_SITEMAP, "/": links(...first) };
    for (const href of first) pages[href] = links(...beyond); // every page links to the same 10
    const { result } = await run(pages);
    expect(result.totalFound).toBe(CAPS.crawlPages);
    expect(result.notes).toContainEqual(
      expect.objectContaining({ code: "crawl_capped", count: beyond.length }),
    );
  });

  it("does not follow a redirect to the same address with a slash back again", async () => {
    const { result } = await run({
      ...NO_SITEMAP,
      "/": links("/a"),
      "/a": redirect("/a/"),
      "/a/": links("/b"),
    });
    expect(urls(result)).toContain(`${ORIGIN}/b`);
  });
});

describe("findPages: it never leaves the origin", () => {
  const hostile = [
    "https://other.test/a",
    "//evil.test/a",
    "http://site.test/a",
    "https://www.site.test/a",
    "https://site.test:8443/a",
    "https://site.test.evil.test/a",
    "https://localhost.evil.test/a",
    "https://user:pw@site.test/a",
    "https://site.test@evil.test/a",
    "javascript:alert(1)",
    "data:text/html,hi",
    "file:///etc/passwd",
    "mailto:a@b.c",
    "ftp://site.test/x",
  ];

  it("does not ask for a link that leads elsewhere", async () => {
    const { fake, result } = await run({
      ...NO_SITEMAP,
      "/": links("/inside", ...hostile),
      "/inside": links(),
    });
    expect(fake.outside).toEqual([]);
    expect(fake.requests.every((url) => url.startsWith(`${ORIGIN}/`))).toBe(true);
    expect(urls(result).sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/inside`]);
  });

  it("does not ask for a sitemap, a child of an index or a location on another origin", async () => {
    const index = xml(
      `<sitemapindex><sitemap><loc>${ORIGIN}/ok.xml</loc></sitemap>${hostile.map((url) => `<sitemap><loc>${url}</loc></sitemap>`).join("")}</sitemapindex>`,
    );
    const ok = xml(
      `<urlset>${hostile.map((url) => `<url><loc>${url}</loc></url>`).join("")}<url><loc>${ORIGIN}/fine</loc></url></urlset>`,
    );
    const { fake, result } = await run({
      "/sitemap.xml": index,
      "/ok.xml": ok,
      "/robots.txt": text(`Sitemap: https://other.test/s.xml\nSitemap: ${ORIGIN}/sitemap.xml`),
    });
    expect(fake.outside).toEqual([]);
    expect(urls(result)).toContain(`${ORIGIN}/fine`);
    expect(result.notes).toContainEqual(expect.objectContaining({ code: "sitemap_other_origin" }));
  });

  it("does not follow a page that redirects off the origin", async () => {
    const { fake } = await run({
      ...NO_SITEMAP,
      "/": links("/away"),
      "/away": redirect("https://other.test/x"),
    });
    expect(fake.outside).toEqual([]);
  });

  it("only sends addresses that are written with the tracking and the fragment taken off", async () => {
    const { fake } = await run({
      ...NO_SITEMAP,
      "/": links("/a?utm_source=x#top", "/a/?fbclid=1"),
    });
    expect(fake.paths().filter((path) => path.startsWith("/a"))).toEqual(["/a"]);
  });
});

describe("findPages: errors do not give away the address", () => {
  it("names the origin and nothing else", async () => {
    const http: HttpClient = {
      get: () =>
        Promise.reject(
          new FlawDotError(
            "UNREACHABLE",
            "Could not reach https://site.test. Is your dev server running?",
          ),
        ),
    };
    const error = await failure(
      findPages(`${ORIGIN}/secret?token=SECRET`, { coverage: "site", limit: 20 }, http, never),
    );
    expect(JSON.stringify(error.toShape())).not.toContain("SECRET");
  });

  it("an address that is refused is not repeated in the message", async () => {
    const error = await failure(
      findPages(
        "https://user:SECRET@site.test/x?token=SECRET",
        { coverage: "site", limit: 20 },
        createMemoryHttp(SITE).http,
        never,
      ),
    );
    expect(error.message).not.toContain("SECRET");
  });
});

describe("findPages: cancelling", () => {
  it("says CANCELLED when the signal is aborted in the middle, and asks for nothing after that", async () => {
    const controller = new AbortController();
    const hrefs = Array.from({ length: 40 }, (_, n) => `/p${String(n)}`);
    let aborted = -1;
    const fake = createMemoryHttp(site({ ...NO_SITEMAP, "/": links(...hrefs) }), ORIGIN, {
      onRequest: (url) => {
        if (url.endsWith("/p3")) {
          controller.abort();
          aborted = fakeCount();
        }
      },
    });
    const fakeCount = (): number => fake.requests.length;
    const error = await failure(
      findPages(`${ORIGIN}/`, { coverage: "site", limit: 20 }, fake.http, controller.signal),
    );
    expect(error.code).toBe("CANCELLED");
    expect(fake.requests.length).toBeLessThanOrEqual(aborted + CONCURRENCY); // the ones already running
  });

  it("does not ask for anything when it is aborted before", async () => {
    const controller = new AbortController();
    controller.abort();
    const fake = createMemoryHttp(SITE);
    const error = await failure(
      findPages(`${ORIGIN}/`, { coverage: "page", limit: 20 }, fake.http, controller.signal),
    );
    expect(error.code).toBe("CANCELLED");
    expect(fake.requests).toEqual([]);
  });
});

describe("findPages: the languages that the pages declare", () => {
  const page = (lang: string | null, body = ""): Page => ({
    body: `<!doctype html><html${lang === null ? "" : ` lang="${lang}"`}><head></head><body>${body}</body></html>`,
  });
  const patternOf = (result: { pages: { url: string; templatePattern: string }[] }, path: string) =>
    result.pages.find((p) => p.url === `${ORIGIN}${path}`)?.templatePattern;
  const folders = ["/en/about", "/en/pricing", "/ai/about", "/ai/pricing"];
  const leaves = Object.fromEntries(folders.map((path) => [path, page(null)]));

  it("reads a folder of two letters as a section when the entry page says which languages the site has", async () => {
    const entry = `<!doctype html><html lang="en"><head><link rel="alternate" hreflang="it" href="/it/"></head><body>${folders.map((p) => `<a href="${p}">x</a>`).join("")}</body></html>`;
    const { result } = await run({ "/": { body: entry }, ...leaves }, {}, new Map());
    expect(patternOf(result, "/ai/about")).toBe("/ai/:slug");
    expect(patternOf(result, "/ai/pricing")).toBe("/ai/:slug");
    expect(patternOf(result, "/en/about")).toBe("/en/about");
    expect(patternOf(result, "/en/pricing")).toBe("/en/pricing");
  });

  it("reads them from the xhtml:link of a sitemap", async () => {
    const sitemap =
      `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml">` +
      folders.map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join("") +
      `<url><loc>${ORIGIN}/</loc><xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}/en/about"/>` +
      `<xhtml:link rel="alternate" hreflang="it" href="${ORIGIN}/it/about"/></url></urlset>`;
    const { result } = await run(
      { "/": page(null), "/sitemap.xml": xml(sitemap), ...leaves },
      {},
      new Map(),
    );
    expect(patternOf(result, "/ai/about")).toBe("/ai/:slug");
    expect(patternOf(result, "/en/pricing")).toBe("/en/pricing");
  });

  it("reads them from the lang of the pages that were downloaded", async () => {
    const entry = `<!doctype html><html><body>${["/en/a", "/it/a", "/ai/a", "/ai/b"].map((p) => `<a href="${p}">x</a>`).join("")}</body></html>`;
    const { result } = await run(
      {
        "/": { body: entry },
        "/en/a": page("en"),
        "/it/a": page("it"),
        "/ai/a": page("en"),
        "/ai/b": page("en"),
      },
      {},
      new Map(),
    );
    expect(patternOf(result, "/ai/a")).toBe("/ai/:slug");
    expect(patternOf(result, "/ai/b")).toBe("/ai/:slug");
  });

  it("is the rule of two letters when no page says a language", async () => {
    const entry = `<!doctype html><html><body>${folders.map((p) => `<a href="${p}">x</a>`).join("")}</body></html>`;
    const { result } = await run({ "/": { body: entry }, ...leaves }, {}, new Map());
    expect(patternOf(result, "/ai/about")).toBe("/ai/about");
    expect(patternOf(result, "/ai/pricing")).toBe("/ai/pricing");
  });

  it("does not read the languages of the page of an entry that answers with an error", async () => {
    const entry = `<!doctype html><html lang="en"><body>${folders.map((p) => `<a href="${p}">x</a>`).join("")}</body></html>`;
    const { result } = await run(
      {
        "/": { status: 500, body: entry },
        "/sitemap.xml": xml(
          `<urlset>${folders.map((p) => `<url><loc>${ORIGIN}${p}</loc></url>`).join("")}</urlset>`,
        ),
        ...leaves,
      },
      {},
      new Map(),
    );
    expect(patternOf(result, "/ai/about")).toBe("/ai/about");
  });
});
