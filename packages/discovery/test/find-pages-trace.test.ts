import { describe, expect, it, vi } from "vitest";
import { findPages, type FindPagesOptions, type SearchTrace } from "../src/find-pages.js";
import { never } from "./support/errors.js";
import { ORIGIN, createMemoryHttp } from "./support/memory-http.js";
import {
  SITE_64,
  changed,
  loadSiteDir,
  redirect,
  withOrigin,
  type Page,
  type Site,
} from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const SITE = withOrigin(loadSiteDir(SITE_64), ORIGIN);
const NO_SITEMAP: Record<string, Page | null> = {
  "/robots.txt": null,
  "/sitemap.xml": null,
};
const doc = (body: string, lang?: string): Page => ({
  body: `<!doctype html><html${lang === undefined ? "" : ` lang="${lang}"`}><body>${body}</body></html>`,
});
const trace = (): SearchTrace => ({ digests: new Map(), languages: new Set() });

async function run(
  changes: Record<string, Page | null>,
  options: Partial<FindPagesOptions> = {},
  withTrace: SearchTrace | null = trace(),
  base: Site = SITE,
) {
  const fake = createMemoryHttp(changed(base, changes), ORIGIN);
  const result = await findPages(
    `${ORIGIN}/`,
    { coverage: "site", limit: 20, ...options },
    fake.http,
    never,
    withTrace ?? undefined,
  );
  return { result, fake };
}

describe("findPages: the trace of what it downloaded", () => {
  it("gives the skeleton and the language of the entry", async () => {
    const t = trace();
    await run({}, {}, t);
    const entry = t.digests.get(`${ORIGIN}/`);
    expect(entry?.lang).toBe("en");
    expect(entry?.skeleton.has("body>header")).toBe(true);
    expect(entry?.skeleton.has("body>main")).toBe(true);
  });

  it("gives one for each page of the first level that the search downloads, by the address in the result", async () => {
    const t = trace();
    const { result } = await run(
      {
        ...NO_SITEMAP,
        "/": doc('<a href="/a">a</a><a href="/b">b</a>', "en"),
        "/a": doc("<main><h1>a</h1></main>", "en"),
        "/b": doc("<form><input></form>", "fr"),
      },
      {},
      t,
    );
    expect([...t.digests.keys()].sort()).toEqual([`${ORIGIN}/`, `${ORIGIN}/a`, `${ORIGIN}/b`]);
    expect(t.digests.get(`${ORIGIN}/a`)?.skeleton).toEqual(new Set(["body>main", "main>h1"]));
    expect(t.digests.get(`${ORIGIN}/b`)?.lang).toBe("fr");
    for (const key of t.digests.keys()) expect(result.pages.map((p) => p.url)).toContain(key);
  });

  it("keys a page that redirected by where it ended, which is the address in the result", async () => {
    const t = trace();
    const { result } = await run(
      {
        ...NO_SITEMAP,
        "/": doc('<a href="/old">x</a>', "en"),
        "/old": redirect("/new"),
        "/new": doc("<main></main>", "en"),
      },
      {},
      t,
    );
    expect(t.digests.has(`${ORIGIN}/new`)).toBe(true);
    expect(t.digests.has(`${ORIGIN}/old`)).toBe(false);
    expect(result.pages.map((p) => p.url)).toContain(`${ORIGIN}/new`);
  });

  it("gives none for a page that did not answer with a page, and none for an entry that answered with an error", async () => {
    const t = trace();
    await run(
      {
        ...NO_SITEMAP,
        "/": doc('<a href="/gone">x</a><a href="/file">y</a>', "en"),
        "/gone": null,
        "/file": { type: "application/pdf", body: "%PDF" },
      },
      {},
      t,
    );
    expect([...t.digests.keys()]).toEqual([`${ORIGIN}/`]);

    const failed = trace();
    await run(
      { ...NO_SITEMAP, "/": { status: 500, body: "<html lang=en><main></main></html>" } },
      {},
      failed,
    );
    expect(failed.digests.size).toBe(0);
  });

  it("gives one for each page of the sample, when the links are counted from a sitemap that is enough", async () => {
    const t = trace();
    await run({}, { countInLinks: true }, t);
    expect([...t.digests.keys()].sort()).toEqual(
      ["/", "/pricing", "/about", "/contact", "/blog", "/products", "/docs/getting-started"]
        .map((path) => ORIGIN + path)
        .sort(),
    );
  });

  it("gives none for a page whose body was cut: its skeleton would be only a part of it", async () => {
    const t = trace();
    await run(
      {
        ...NO_SITEMAP,
        "/": { ...doc('<a href="/big">b</a><a href="/ok">o</a>', "en"), truncated: true },
        "/big": { ...doc("<main><h1>a</h1></main>", "en"), truncated: true },
        "/ok": doc("<main><h1>a</h1></main>", "en"),
      },
      {},
      t,
    );
    expect([...t.digests.keys()]).toEqual([`${ORIGIN}/ok`]);

    const sampled = trace();
    await run(
      { "/pricing": { ...doc("<main></main>", "en"), truncated: true } },
      { countInLinks: true },
      sampled,
    );
    expect(sampled.digests.has(`${ORIGIN}/pricing`)).toBe(false);
    expect(sampled.digests.has(`${ORIGIN}/about`)).toBe(true);
  });

  it("gives none for the pages that it did not download: those that only a sitemap lists", async () => {
    const t = trace();
    await run({}, {}, t);
    expect([...t.digests.keys()]).toEqual([`${ORIGIN}/`]);
  });

  it("puts the languages that it reads in the trace, those of the sitemaps too", async () => {
    const t = trace();
    await run(
      {
        ...NO_SITEMAP,
        "/": doc('<a href="/a">a</a>', "en"),
        "/a": doc("<main></main>", "it"),
        "/sitemap.xml": {
          type: "application/xml",
          body: `<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${ORIGIN}/a</loc><xhtml:link rel="alternate" hreflang="de" href="${ORIGIN}/de/a"/></url></urlset>`,
        },
      },
      {},
      t,
    );
    expect([...t.languages].sort()).toEqual(["de", "en", "it"]);
  });

  it("uses the languages that the trace already has", async () => {
    const t: SearchTrace = { digests: new Map(), languages: new Set(["xx"]) };
    await run({}, {}, t);
    expect(t.languages.has("xx")).toBe(true);
    expect(t.languages.has("en")).toBe(true);
  });

  it("does not trace a search of one page: it asks nothing but the address", async () => {
    const t = trace();
    const { fake } = await run({}, { coverage: "page" }, t);
    expect(fake.paths()).toEqual(["/"]);
    expect(t.digests.size).toBe(0);
  });

  it("finds the same pages, in the same order, with the trace and without it", async () => {
    const withTrace = await run({}, { countInLinks: true });
    const without = await run({}, { countInLinks: true }, null);
    expect(without.result).toEqual(withTrace.result);
    expect(without.fake.paths()).toEqual(withTrace.fake.paths());
  });
});
