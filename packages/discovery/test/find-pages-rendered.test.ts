import { FlawDotError, type RenderedPage } from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import { findPages, type FindPagesOptions, type SearchTrace } from "../src/find-pages.js";
import { RENDER_FIRST_LEVEL, createRenderSession } from "../src/rendered.js";
import { never } from "./support/errors.js";
import { fakeRendered, type FakeRendered } from "./support/fake-rendered.js";
import { ORIGIN, createMemoryHttp } from "./support/memory-http.js";
import {
  SITE_64,
  changed,
  html,
  loadSiteDir,
  withOrigin,
  type Page,
  type Site,
} from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const SHELL: Page = {
  body: '<!doctype html><html lang="en"><body><div id="app"></div><script src="/app.js"></script></body></html>',
};
/** A single-page app that lists no sitemap: the text of every page is the same shell. */
const SPA: Record<string, Page | null> = { "/robots.txt": null, "/sitemap.xml": null, "/": SHELL };
const at = (path: string): string => `${ORIGIN}${path}`;
const drawn = (links: string[], extra: Partial<RenderedPage> = {}): RenderedPage => ({
  links: links.map((l) => (l.startsWith("/") && !l.startsWith("//") ? at(l) : l)),
  finalUrl: at("/"),
  ...extra,
});

async function run(
  port: FakeRendered | undefined,
  changes: Record<string, Page | null> = SPA,
  options: Partial<FindPagesOptions> = {},
  session: { pageCap?: number; totalMs?: number } = {},
  trace?: SearchTrace,
  base: Site = withOrigin(loadSiteDir(SITE_64), ORIGIN),
) {
  const fake = createMemoryHttp(changed(base, changes), ORIGIN);
  const result = await findPages(
    `${ORIGIN}/`,
    { coverage: "site", limit: 20, ...options },
    fake.http,
    never,
    trace,
    port === undefined ? undefined : createRenderSession(port, session),
  );
  return { result, fake };
}
const urls = (result: { pages: { url: string }[] }): string[] =>
  result.pages.map((p) => p.url.slice(ORIGIN.length));
const SITE_OF_SPA = (): Record<string, RenderedPage> => ({
  [at("/")]: drawn(
    ["/products", "/about", "//evil.example/x", "javascript:void(0)", "mailto:a@b.test"],
    {
      html: "<main><h1>home</h1></main>",
    },
  ),
  [at("/products")]: drawn(["/products/1", "/products/2", "/about"], {
    finalUrl: at("/products"),
    html: "<main><ul><li>a</li></ul></main>",
  }),
  [at("/about")]: drawn([], { finalUrl: at("/about"), html: "<main><h1>about</h1></main>" }),
});

describe("findPages with a browser: a site that builds its links with JavaScript", () => {
  it("finds the pages from the drawn links, two levels deep, and tells how many pages were read", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    const { result } = await run(port);
    expect(urls(result).sort()).toEqual(["/", "/about", "/products", "/products/1", "/products/2"]);
    expect(port.calls).toEqual([at("/"), at("/products"), at("/about")]);
    const note = result.notes.find((n) => n.code === "rendered_links");
    expect(note?.count).toBe(3);
    expect(note?.message).not.toContain("/products");
    expect(result.notes.map((n) => n.code)).not.toContain("single_page");
  });

  it("applies the same rule to the links as to any link: other origins, scripts and credentials are dropped", async () => {
    const port = fakeRendered({
      [at("/")]: drawn([
        "/ok",
        "//evil.example/x",
        "https://other.test/p",
        "javascript:alert(1)",
        "data:text/html,x",
        "https://user:pw@site.test/x",
        "/file.pdf",
      ]),
      [at("/ok")]: drawn([], { finalUrl: at("/ok") }),
    });
    const { result, fake } = await run(port);
    expect(urls(result).sort()).toEqual(["/", "/ok"]);
    expect(fake.outside).toEqual([]);
  });

  it("counts who links to whom from the drawn pages, in the order of the document", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    const { result } = await run(port);
    const inLinks = (path: string): number =>
      result.pages.find((p) => p.url === at(path))?.inLinks ?? -1;
    expect(inLinks("/about")).toBe(2); // the entry and the products page
    expect(inLinks("/products/1")).toBe(1);
    expect(urls(result)[0]).toBe("/");
  });

  it("reads one page at a time", async () => {
    const pages: Record<string, RenderedPage> = {
      [at("/")]: drawn(["/a", "/b", "/c", "/d", "/e"]),
    };
    for (const p of ["a", "b", "c", "d", "e"])
      pages[at(`/${p}`)] = drawn([], { finalUrl: at(`/${p}`) });
    const port = fakeRendered(pages);
    await run(port);
    expect(port.calls).toHaveLength(6);
    expect(port.peak()).toBe(1);
  });

  it("reads the first 20 pages of the first level and lists the others without reading them", async () => {
    const names = Array.from({ length: 30 }, (_, n) => `/p${String(n)}`);
    const pages: Record<string, RenderedPage> = { [at("/")]: drawn(names) };
    for (const p of names) pages[at(p)] = drawn([`${p}/deep`], { finalUrl: at(p) });
    const port = fakeRendered(pages);
    const { result } = await run(port);
    expect(RENDER_FIRST_LEVEL).toBe(20);
    expect(port.calls).toEqual([at("/"), ...names.slice(0, 20).map(at)]);
    expect(urls(result)).toContain("/p29");
    expect(urls(result)).toContain("/p0/deep");
    expect(urls(result)).not.toContain("/p25/deep");
    expect(result.notes.map((n) => n.code)).not.toContain("pages_unreadable");
    expect(result.notes.find((n) => n.code === "rendered_links")?.count).toBe(21);
  });

  it("does not read a page that the robots.txt disallows when it is asked to leave them out", async () => {
    const port = fakeRendered({
      [at("/")]: drawn(["/open", "/private/a"]),
      [at("/open")]: drawn([], { finalUrl: at("/open") }),
      [at("/private/a")]: drawn([], { finalUrl: at("/private/a") }),
    });
    const { result } = await run(
      port,
      {
        ...SPA,
        "/robots.txt": { type: "text/plain", body: "User-agent: *\nDisallow: /private/\n" },
      },
      { respectRobots: true },
    );
    expect(port.calls).toEqual([at("/"), at("/open")]);
    expect(urls(result)).not.toContain("/private/a");
  });

  it("leaves out a page that the browser could not read, and says so", async () => {
    const port = fakeRendered({
      [at("/")]: drawn(["/ok", "/slow", "/login"]),
      [at("/ok")]: drawn([], { finalUrl: at("/ok") }),
      [at("/slow")]: new FlawDotError("TIMEOUT", "Too slow."),
      [at("/login")]: new FlawDotError("LOGIN_REQUIRED", "Login."),
    });
    const { result } = await run(port);
    expect(urls(result).sort()).toEqual(["/", "/ok"]);
    expect(result.notes.find((n) => n.code === "pages_unreadable")?.count).toBe(2);
    expect(result.notes.find((n) => n.code === "rendered_links")?.count).toBe(2);
  });

  it("follows a page that moved on the origin to where it ended", async () => {
    const port = fakeRendered({
      [at("/")]: drawn(["/old"]),
      [at("/old")]: drawn(["/x"], { finalUrl: at("/new") }),
    });
    const { result } = await run(port);
    expect(urls(result).sort()).toEqual(["/", "/new", "/x"]);
  });

  it("leaves out a page that ended on another origin, and does not use its links", async () => {
    const port = fakeRendered({
      [at("/")]: drawn(["/away"]),
      [at("/away")]: drawn(["/never"], { finalUrl: "https://other.test/landed" }),
    });
    const { result } = await run(port);
    expect(urls(result)).toEqual(["/"]);
    expect(result.notes.map((n) => n.code)).toContain("pages_unreadable");
  });

  it("stops reading when the limit of reads is reached, and lists what it did not read", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    const { result } = await run(port, SPA, {}, { pageCap: 2 });
    expect(port.calls).toEqual([at("/"), at("/products")]);
    expect(urls(result)).toContain("/about");
    expect(result.notes.map((n) => n.code)).not.toContain("pages_unreadable");
    expect(result.notes.find((n) => n.code === "rendered_links")?.count).toBe(2);
  });

  it("goes on with a cancel", async () => {
    const controller = new AbortController();
    const port = fakeRendered(SITE_OF_SPA(), { onGet: () => controller.abort() });
    const fake = createMemoryHttp(changed(withOrigin(loadSiteDir(SITE_64), ORIGIN), SPA), ORIGIN);
    await expect(
      findPages(
        `${ORIGIN}/`,
        { coverage: "site", limit: 20 },
        fake.http,
        controller.signal,
        undefined,
        createRenderSession(port),
      ),
    ).rejects.toMatchObject({ code: "CANCELLED" });
  });
});

describe("findPages with a browser: when the browser is not used", () => {
  it("is not used without a port: the result is what it was, with the note of a single page", async () => {
    const { result, fake } = await run(undefined);
    expect(urls(result)).toEqual(["/"]);
    expect(result.notes.map((n) => n.code)).toContain("single_page");
    expect(result.notes.map((n) => n.code)).not.toContain("rendered_links");
    expect(fake.paths()).toEqual(["/", "/robots.txt", "/sitemap.xml"]);
  });

  it("is not used for a single page", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    await run(port, SPA, { coverage: "page" });
    expect(port.calls).toEqual([]);
  });

  it("is not used when the text of the entry has links to other pages", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    const { result } = await run(port, {
      ...SPA,
      "/": html('<a href="/a">a</a><a href="/">home</a>'),
      "/a": html(""),
    });
    expect(port.calls).toEqual([]);
    expect(urls(result).sort()).toEqual(["/", "/a"]);
  });

  it("is used when the only link of the entry is to itself", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    await run(port, {
      ...SPA,
      "/": { body: '<html><body><a href="/">home</a><div id=app></div></body></html>' },
    });
    expect(port.calls).toContain(at("/"));
  });

  it("is not used when the entry answered with an error", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    const { result } = await run(port, { ...SPA, "/": { status: 500, body: SHELL.body ?? "" } });
    expect(port.calls).toEqual([]);
    expect(result.notes.map((n) => n.code)).toContain("entry_error_status");
  });

  it("does not read the pages when the sitemaps already give the limit of pages", async () => {
    const port = fakeRendered(SITE_OF_SPA());
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const { result } = await run(port, { "/": SHELL }, {}, {}, trace);
    expect(port.calls).toEqual([]);
    expect(result.totalFound).toBe(64);
    expect(trace.scripted).toBe(true);
  });

  it("gives up when the browser cannot read the entry, and behaves as without it", async () => {
    const port = fakeRendered({ [at("/")]: new FlawDotError("INTERNAL", "No browser.") });
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const { result } = await run(port, SPA, {}, {}, trace);
    expect(port.calls).toEqual([at("/")]);
    expect(urls(result)).toEqual(["/"]);
    expect(result.notes.map((n) => n.code)).toContain("single_page");
    expect(result.notes.map((n) => n.code)).not.toContain("rendered_links");
    expect(trace.scripted).toBeFalsy();
  });

  it("says a single page when the browser finds no links either", async () => {
    const port = fakeRendered({ [at("/")]: drawn([], { html: "<main></main>" }) });
    const { result } = await run(port);
    expect(urls(result)).toEqual(["/"]);
    expect(result.notes.map((n) => n.code)).toContain("single_page");
  });
});

describe("findPages with a browser: what it leaves in the trace", () => {
  it("replaces the skeleton of the entry text with the one of the drawn page, and takes the languages of it", async () => {
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const port = fakeRendered({
      [at("/")]: drawn(["/a"], {
        html: '<html lang="fr"><body><main><h1>x</h1></main></body></html>',
      }),
      [at("/a")]: drawn([], {
        finalUrl: at("/a"),
        html: '<html lang="it"><body><form><input></form></body></html>',
      }),
    });
    await run(port, SPA, {}, {}, trace);
    expect(trace.digests.get(at("/"))?.skeleton).toEqual(new Set(["body>main", "main>h1"]));
    expect(trace.digests.get(at("/a"))?.skeleton).toEqual(new Set(["body>form", "form>input"]));
    expect([...trace.languages].sort()).toEqual(["en", "fr", "it"]);
    expect([...(trace.rendered ?? [])].sort()).toEqual([at("/"), at("/a")]);
    expect(trace.scripted).toBe(true);
  });

  it("keeps no skeleton for a drawn page that is too large to come with its html", async () => {
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const port = fakeRendered({
      [at("/")]: drawn(["/a"]),
      [at("/a")]: drawn([], { finalUrl: at("/a") }),
    });
    await run(port, SPA, {}, {}, trace);
    expect(trace.digests.has(at("/"))).toBe(false);
    expect(trace.digests.has(at("/a"))).toBe(false);
    expect(trace.rendered?.size ?? 0).toBe(0);
  });
});
