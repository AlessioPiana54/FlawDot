import { FlawDotError, type DiscoverOptions, type RenderedPage } from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import { createUrlDiscovery } from "../src/discover.js";
import { findPages, type FindPagesOptions, type SearchTrace } from "../src/find-pages.js";
import { createRenderSession } from "../src/rendered.js";
import { never } from "./support/errors.js";
import { fakeRendered, type FakeRendered } from "./support/fake-rendered.js";
import { ORIGIN, createMemoryHttp } from "./support/memory-http.js";
import type { Page, Site } from "./support/site.js";

// What the search finds beyond the links of the text: a menu that a script builds beside links that are written, the
// pages of a router with a hash, and a page that asks for a login after it has loaded.

vi.setConfig({ testTimeout: 30_000 });

const at = (path: string): string => `${ORIGIN}${path}`;
const page = (body: string, head = ""): Page => ({
  body: `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`,
});
const drawn = (path: string, links: string[], html?: string): RenderedPage => ({
  links: links.map((l) => (l.startsWith("/") && !l.startsWith("//") ? at(l) : l)),
  finalUrl: at(path),
  ...(html === undefined ? {} : { html: `<html lang="en"><body>${html}</body></html>` }),
});
const site = (pages: Record<string, Page>): Site =>
  new Map<string, Page>([["/robots.txt", { status: 404, body: "" }], ...Object.entries(pages)]);

async function search(
  pages: Record<string, Page>,
  port: FakeRendered | undefined,
  options: Partial<FindPagesOptions> = {},
  trace?: SearchTrace,
  entry = "/",
) {
  const fake = createMemoryHttp(site(pages), ORIGIN);
  const result = await findPages(
    at(entry),
    { coverage: "site", limit: 20, ...options },
    fake.http,
    never,
    trace,
    port === undefined ? undefined : createRenderSession(port),
  );
  return { result, fake };
}
const paths = (result: { pages: { url: string }[] }): string[] =>
  result.pages.map((p) => p.url.slice(ORIGIN.length)).sort();
const codes = (result: { notes?: { code: string }[] }): string[] =>
  (result.notes ?? []).map((n) => n.code);

/** A sitemap that gives the one page that a search with a limit of 1 wants: the links are then not followed. */
const SITEMAP_OF_ONE: Page = {
  type: "application/xml",
  body: `<urlset><url><loc>${ORIGIN}/</loc></url></urlset>`,
};

/** A footer that is written in the page and a menu that its script builds after the load. */
const MIXED = page(
  '<nav id="menu"></nav><main>Shop</main><footer><a href="/privacy">Privacy</a></footer><script src="/menu.js"></script>',
);

describe("findPages: a menu that a script builds beside links that are written", () => {
  it("reads the page in the browser when it can run a script, and follows the links of the menu too", async () => {
    const port = fakeRendered({
      [at("/")]: drawn("/", ["/products", "/about", "/privacy"], "<nav></nav><main>x</main>"),
      [at("/products")]: drawn("/products", ["/products/1"]),
      [at("/about")]: drawn("/about", []),
      [at("/privacy")]: drawn("/privacy", []),
    });
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const { result } = await search(
      { "/": MIXED, "/privacy": page("p"), "/products": page(""), "/about": page("") },
      port,
      {},
      trace,
    );
    expect(paths(result)).toEqual(["/", "/about", "/privacy", "/products", "/products/1"]);
    expect(port.calls).toEqual([at("/"), at("/products"), at("/about"), at("/privacy")]);
    expect(result.notes.find((n) => n.code === "rendered_links")?.count).toBe(4);
    expect(trace.scripted).toBe(true);
    expect(trace.rendered?.has(at("/"))).toBe(true);
  });

  it("keeps a written link that the drawn page does not have", async () => {
    const port = fakeRendered({
      [at("/")]: drawn("/", ["/products"]),
      [at("/products")]: drawn("/products", []),
      [at("/privacy")]: drawn("/privacy", []),
    });
    const { result } = await search({ "/": MIXED, "/privacy": page("") }, port);
    expect(paths(result)).toEqual(["/", "/privacy", "/products"]);
    expect(port.calls).toEqual([at("/"), at("/products"), at("/privacy")]);
  });

  it("asks the browser once and goes on with the text when the drawn page has no other link", async () => {
    const port = fakeRendered({ [at("/")]: drawn("/", ["/privacy"], "<main>x</main>") });
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const { result, fake } = await search(
      { "/": MIXED, "/privacy": page('<a href="/terms">t</a>'), "/terms": page("") },
      port,
      {},
      trace,
    );
    expect(port.calls).toEqual([at("/")]);
    expect(paths(result)).toEqual(["/", "/privacy", "/terms"]);
    expect(fake.paths()).toContain("/privacy");
    expect(codes(result)).not.toContain("rendered_links");
    expect(trace.scripted).toBeFalsy();
    expect(trace.rendered).toBeUndefined();
  });

  it("does not ask the browser for a page that runs no script, whatever its links", async () => {
    const port = fakeRendered({});
    await search(
      {
        "/": page(
          '<a href="/a">a</a><script type="application/ld+json">{}</script><script type="importmap">{}</script>',
        ),
        "/a": page(""),
      },
      port,
    );
    expect(port.calls).toEqual([]);
  });

  it("asks it for a page with a module, a script of a JavaScript type or a handler of an event", async () => {
    for (const body of [
      '<a href="/a">a</a><script type="module" src="/m.js"></script>',
      '<a href="/a">a</a><script type="text/javascript">1</script>',
      '<a href="/a">a</a><script type="application/x-javascript">1</script>',
      '<body onload="build()"><a href="/a">a</a>',
    ]) {
      const port = fakeRendered({ [at("/")]: drawn("/", ["/a"]) });
      await search({ "/": page(body), "/a": page("") }, port);
      expect(port.calls).toEqual([at("/")]);
    }
  });

  it("does not ask it when the sitemaps give the pages already, or for one page", async () => {
    const port = fakeRendered({ [at("/")]: drawn("/", ["/more"]) });
    await search({ "/": MIXED }, port, { coverage: "page" });
    await search({ "/": MIXED, "/sitemap.xml": SITEMAP_OF_ONE }, port, { limit: 1 });
    expect(port.calls).toEqual([]);
  });
});

describe("findPages: a router with a hash", () => {
  const ROUTER = page(
    '<nav><a href="#/about">About</a><a href="#!/pricing">Pricing</a><a href="#/blog/first">1</a><a href="#/blog/second">2</a><a href="#top">top</a></nav><script src="/app.js"></script>',
  );

  it("finds the pages of the router, and does not download them without a browser (their text is the entry)", async () => {
    const { result, fake } = await search({ "/": ROUTER }, undefined);
    expect(paths(result)).toEqual([
      "/",
      "/#!/pricing",
      "/#/about",
      "/#/blog/first",
      "/#/blog/second",
    ]);
    expect(fake.paths()).toEqual(["/", "/robots.txt", "/sitemap.xml"]);
    expect(codes(result)).not.toContain("single_page");
    const pattern = (path: string): string | undefined =>
      result.pages.find((p) => p.url === at(path))?.templatePattern;
    expect(pattern("/#/blog/first")).toBe("/#/blog/:slug");
    expect(pattern("/#/blog/second")).toBe("/#/blog/:slug");
    expect(pattern("/#/about")).toBe("/#/about");
    expect(pattern("/#!/pricing")).toBe("/#!/pricing");
    expect(pattern("/")).toBe("/");
  });

  it("reads them in the browser when there is one, as a site that builds its links", async () => {
    const port = fakeRendered({
      [at("/")]: drawn("/", ["/#/about", "/#/blog/first"]),
      [at("/#/about")]: drawn("/#/about", ["/#/team"]),
      [at("/#/blog/first")]: drawn("/#/blog/first", []),
      [at("/#!/pricing")]: drawn("/#!/pricing", []),
      [at("/#/blog/second")]: drawn("/#/blog/second", []),
    });
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const { result, fake } = await search({ "/": ROUTER }, port, {}, trace);
    expect(trace.scripted).toBe(true);
    expect(port.calls).toEqual([
      at("/"),
      at("/#/about"),
      at("/#/blog/first"),
      at("/#!/pricing"),
      at("/#/blog/second"),
    ]);
    expect(paths(result)).toContain("/#/team");
    expect(fake.paths()).toEqual(["/", "/robots.txt", "/sitemap.xml"]);
  });

  it("knows a site whose only links are routes as one that builds its links, also when its pages are not followed", async () => {
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const port = fakeRendered({});
    await search({ "/": ROUTER, "/sitemap.xml": SITEMAP_OF_ONE }, port, { limit: 1 }, trace);
    expect(trace.scripted).toBe(true);
    expect(port.calls).toEqual([]);
  });

  it("keeps the route of the address that was given, also through a redirect, and keeps no skeleton of its text", async () => {
    const trace: SearchTrace = { digests: new Map(), languages: new Set() };
    const { result } = await search(
      { "/old": { status: 301, location: "/app", body: "" }, "/app": ROUTER },
      undefined,
      { coverage: "page" },
      undefined,
      "/old#/about",
    );
    expect(result.entry).toBe(at("/app#/about"));
    const site = await search({ "/": ROUTER }, undefined, {}, trace, "/#/about");
    expect(site.result.entry).toBe(at("/#/about"));
    expect(trace.digests.has(at("/#/about"))).toBe(false);
  });

  it("does not download the pages of a router to count the links to them", async () => {
    const sitemap = `<urlset>${["/", "/#/a", "/#/b"].map((p) => `<url><loc>${at(p)}</loc></url>`).join("")}</urlset>`;
    const { fake } = await search(
      {
        "/": page('<a href="#/a">a</a><a href="#/b">b</a><a href="/plain">p</a>'),
        "/plain": page(""),
        "/sitemap.xml": { type: "application/xml", body: sitemap },
      },
      undefined,
      { limit: 3, countInLinks: true },
    );
    expect(fake.paths()).toEqual(["/", "/robots.txt", "/sitemap.xml", "/plain"]);
  });
});

describe("findPages: a page that asks for a login", () => {
  it("says so in a note when the entry shows a login after it loads, and not that the site is one page", async () => {
    const port = fakeRendered({
      [at("/")]: new FlawDotError("LOGIN_REQUIRED", "A login shows over the page."),
    });
    const { result } = await search({ "/": page('<div id="app"></div><script></script>') }, port);
    const note = result.notes.find((n) => n.code === "login_required");
    expect(note?.count).toBe(1);
    expect(note?.message).not.toContain(ORIGIN);
    expect(codes(result)).not.toContain("single_page");
    expect(codes(result)).not.toContain("rendered_links");
  });

  it("counts the pages of the first level that ask for one, which stay unreadable", async () => {
    const port = fakeRendered({
      [at("/")]: drawn("/", ["/open", "/account", "/orders"]),
      [at("/open")]: drawn("/open", []),
      [at("/account")]: new FlawDotError("LOGIN_REQUIRED", "Login."),
      [at("/orders")]: new FlawDotError("LOGIN_REQUIRED", "Login."),
    });
    const { result } = await search({ "/": page('<div id="app"></div>') }, port);
    expect(result.notes.find((n) => n.code === "login_required")?.count).toBe(2);
    expect(result.notes.find((n) => n.code === "pages_unreadable")?.count).toBe(2);
    expect(paths(result)).toEqual(["/", "/open"]);
  });

  it("gives no note of a login when no page asked for one", async () => {
    const port = fakeRendered({ [at("/")]: new FlawDotError("TIMEOUT", "Slow.") });
    const { result } = await search({ "/": page('<div id="app"></div>') }, port);
    expect(codes(result)).not.toContain("login_required");
    expect(codes(result)).toContain("single_page");
  });
});

describe("createUrlDiscovery: a login while the templates are checked", () => {
  const OPTIONS: DiscoverOptions = {
    coverage: "site",
    viewports: ["desktop"],
    ai: { kind: "none" },
    limit: 20,
  };
  const SHELL = page('<div id="app"></div><script src="/app.js"></script>');

  it("counts the pages that asked for a login in the search and in the check together", async () => {
    // The entry links to three products and an account page; the products are read again for their structure.
    const port = fakeRendered({
      [at("/")]: drawn("/", ["/p/1", "/p/2", "/p/3", "/account"]),
      [at("/p/1")]: drawn("/p/1", [], "<main><ul><li>a</li></ul></main>"),
      [at("/p/2")]: new FlawDotError("LOGIN_REQUIRED", "Login."),
      [at("/p/3")]: drawn("/p/3", [], "<main><ul><li>a</li></ul></main>"),
      [at("/account")]: new FlawDotError("LOGIN_REQUIRED", "Login."),
    });
    const discovery = createUrlDiscovery({
      http: createMemoryHttp(site({ "/": SHELL }), ORIGIN).http,
      rendered: port,
    });
    const result = await discovery.discover(at("/"), OPTIONS, never);
    expect(result.notes?.filter((n) => n.code === "login_required")).toEqual([
      expect.objectContaining({ count: 2 }),
    ]);

    // A product that answers in the search and asks for a login when its structure is read is one more.
    let reads = 0;
    const later = fakeRendered({
      [at("/")]: drawn("/", ["/p/1", "/p/2", "/p/3"]),
      [at("/p/1")]: drawn("/p/1", [], "<main></main>"),
      [at("/p/2")]: drawn("/p/2", []),
      [at("/p/3")]: drawn("/p/3", [], "<main></main>"),
    });
    const flaky = {
      ...later,
      get: async (url: string, signal: Parameters<FakeRendered["get"]>[1]) => {
        if (url === at("/p/2") && (reads += 1) > 1) {
          throw new FlawDotError("LOGIN_REQUIRED", "Login.");
        }
        return later.get(url, signal);
      },
    };
    const second = await createUrlDiscovery({
      http: createMemoryHttp(site({ "/": SHELL }), ORIGIN).http,
      rendered: flaky,
    }).discover(at("/"), OPTIONS, never);
    expect(second.notes?.find((n) => n.code === "login_required")?.count).toBe(1);
  });
});

describe("createUrlDiscovery: the templates of a router with a hash", () => {
  const OPTIONS: DiscoverOptions = {
    coverage: "site",
    viewports: ["desktop"],
    ai: { kind: "none" },
    limit: 20,
  };
  const ROUTER = page(
    '<a href="#/about">a</a><a href="#/blog/1-x">1</a><a href="#/blog/2-y">2</a><a href="#/blog/3-z">3</a><script src="/app.js"></script>',
  );

  it("does not check a template of routes by their text, which is the entry: it stays by address without a browser", async () => {
    const fake = createMemoryHttp(site({ "/": ROUTER }), ORIGIN);
    const result = await createUrlDiscovery({ http: fake.http }).discover(at("/"), OPTIONS, never);
    expect(result.groups.map((g) => g.templateKey).sort()).toEqual([
      "/",
      "/#/about",
      "/#/blog/:slug",
    ]);
    expect(result.notes?.find((n) => n.code === "templates_unverified")?.count).toBe(1);
    expect(fake.paths()).toEqual(["/", "/robots.txt", "/sitemap.xml"]);
  });

  it("checks it by the pages that the browser draws", async () => {
    const body = "<main><article><h1>t</h1></article></main>";
    const port = fakeRendered({
      [at("/")]: drawn("/", ["/#/about", "/#/blog/1-x", "/#/blog/2-y", "/#/blog/3-z"]),
      [at("/#/about")]: drawn("/#/about", [], "<main></main>"),
      [at("/#/blog/1-x")]: drawn("/#/blog/1-x", [], body),
      [at("/#/blog/2-y")]: drawn("/#/blog/2-y", [], body),
      [at("/#/blog/3-z")]: drawn("/#/blog/3-z", [], body),
    });
    const result = await createUrlDiscovery({
      http: createMemoryHttp(site({ "/": ROUTER }), ORIGIN).http,
      rendered: port,
    }).discover(at("/"), OPTIONS, never);
    expect(result.groups.find((g) => g.templateKey === "/#/blog/:slug")?.size).toBe(3);
    expect(result.notes?.map((n) => n.code)).not.toContain("templates_unverified");
  });
});

describe("createUrlDiscovery: one page of a router with a hash", () => {
  it("gives it the template of its path and its route, as a plan of one page does", async () => {
    const fake = createMemoryHttp(site({ "/": page('<div id="app"></div>') }), ORIGIN);
    const result = await createUrlDiscovery({ http: fake.http }).discover(
      at("/#/about/"),
      { coverage: "page", viewports: ["desktop"], ai: { kind: "none" }, limit: 20 },
      never,
    );
    expect(result.options[0]?.pages).toEqual([
      { url: at("/#/about"), templateKey: "/#/about", templateSize: 1 },
    ]);
    expect(result.groups[0]?.templateKey).toBe("/#/about");
  });
});
