import type { DiscoverOptions, RenderedPage } from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import { createUrlDiscovery } from "../src/discover.js";
import { never } from "./support/errors.js";
import { fakeRendered, type FakeRendered } from "./support/fake-rendered.js";
import { ORIGIN, createMemoryHttp } from "./support/memory-http.js";
import { SITE_64, loadSiteDir, withOrigin, type Page, type Site } from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const at = (path: string): string => `${ORIGIN}${path}`;
const SHELL: Page = {
  body: '<!doctype html><html lang="en"><body><div id="app"></div><script src="/app.js"></script></body></html>',
};
const TEAM =
  "<header><nav></nav></header><main><section><ul><li><h2>n</h2></li></ul></section></main>";
const FORM =
  "<header><nav></nav></header><main><form><label><input></label><button>go</button></form></main>";
const drawn = (path: string, links: string[], body: string): RenderedPage => ({
  links: links.map((l) => (l.startsWith("/") && !l.startsWith("//") ? at(l) : l)),
  finalUrl: at(path),
  html: `<html lang="en"><body>${body}</body></html>`,
});

/** A single-page app: the text of every route is the same shell, and the browser draws three levels of links. */
const ROUTES = [
  "/",
  "/about",
  "/products",
  "/docs/1",
  "/docs/2",
  "/docs/3",
  "/products/1",
  "/products/2",
];
const SPA_SITE = (): Site =>
  new Map<string, Page>([
    ["/robots.txt", { status: 404, body: "" }],
    ...ROUTES.map((route): [string, Page] => [route, SHELL]),
  ]) as Site;
const SPA_PAGES = (): Record<string, RenderedPage> => ({
  [at("/")]: drawn(
    "/",
    [
      "/products",
      "/about",
      "/docs/1",
      "/docs/2",
      "/docs/3",
      "//evil.example/x",
      "javascript:void(0)",
    ],
    "<main><h1>home</h1></main>",
  ),
  [at("/products")]: drawn("/products", ["/products/1", "/products/2"], TEAM),
  [at("/about")]: drawn("/about", [], "<main><h1>about</h1></main>"),
  [at("/docs/1")]: drawn("/docs/1", [], TEAM),
  [at("/docs/2")]: drawn("/docs/2", [], TEAM),
  [at("/docs/3")]: drawn("/docs/3", [], TEAM),
  [at("/products/1")]: drawn("/products/1", ["/products/1/specs"], FORM),
  [at("/products/2")]: drawn("/products/2", [], FORM),
});

const OPTIONS: DiscoverOptions = {
  coverage: "site",
  viewports: ["desktop", "mobile"],
  ai: { kind: "none" },
  limit: 20,
};

async function discover(site: Site, port: FakeRendered | undefined, options = OPTIONS) {
  const fake = createMemoryHttp(site, ORIGIN);
  const result = await createUrlDiscovery({
    http: fake.http,
    ...(port === undefined ? {} : { rendered: port }),
  }).discover(`${ORIGIN}/`, options, never);
  return { result, fake };
}

describe("createUrlDiscovery with a browser: a single-page app", () => {
  it("finds the pages from what the browser drew and groups them by what they drew", async () => {
    const port = fakeRendered(SPA_PAGES());
    const { result } = await discover(SPA_SITE(), port);
    expect(result.groups.map((g) => g.templateKey).sort()).toEqual([
      "/",
      "/about",
      "/docs/:id",
      "/products",
      "/products/:id",
    ]);
    expect(result.totalFound).toBe(8); // two levels are found: the third (/products/1/specs) is only linked by a page that was read for its structure
    const docs = result.groups.find((g) => g.templateKey === "/docs/:id");
    expect(docs?.size).toBe(3);
    expect(docs?.samples).toHaveLength(3);
  });

  it("reads in the browser the entry, the first level and then the pages that stand for the groups", async () => {
    const port = fakeRendered(SPA_PAGES());
    const { result, fake } = await discover(SPA_SITE(), port);
    expect(port.calls).toEqual([
      at("/"),
      at("/products"),
      at("/about"),
      at("/docs/1"),
      at("/docs/2"),
      at("/docs/3"),
      at("/products/1"),
      at("/products/2"),
    ]);
    expect(port.peak()).toBe(1);
    expect(fake.outside).toEqual([]);
    expect(result.notes?.find((n) => n.code === "rendered_links")?.count).toBe(6);
    expect(result.notes?.map((n) => n.code)).not.toContain("single_page");
    expect(result.notes?.map((n) => n.code)).not.toContain("templates_unverified");
  });

  it("gives the options of a site of 5 templates: a page for each, and the estimate of the prototype", async () => {
    const { result } = await discover(SPA_SITE(), fakeRendered(SPA_PAGES()));
    expect(result.options.map((o) => o.id)).toEqual(["recommended", "all"]);
    const recommended = result.options[0];
    expect(recommended?.pages).toHaveLength(5);
    expect(recommended?.captures).toBe(10);
    expect(recommended?.minutes).toBe(2);
    expect(result.options[1]?.pages).toHaveLength(8);
  });

  it("tells two templates apart that the text of the pages could not: the shells are the same", async () => {
    const pages = SPA_PAGES();
    pages[at("/products/2")] = drawn("/products/2", [], TEAM); // one of the two products pages is not a form
    const { result } = await discover(SPA_SITE(), fakeRendered(pages));
    const products = result.groups.filter((g) => g.templateKey.startsWith("/products/:id"));
    expect(products).toHaveLength(2);
    expect(products.every((g) => /#[0-9a-f]{8}$/.test(g.templateKey))).toBe(true);
  });

  it("leaves a group unchecked, and says so, when the browser cannot read its pages", async () => {
    const pages = SPA_PAGES();
    delete pages[at("/products/1")];
    delete pages[at("/products/2")];
    const { result } = await discover(SPA_SITE(), fakeRendered(pages));
    const products = result.groups.find((g) => g.templateKey === "/products/:id");
    expect(products?.samples).toHaveLength(1);
    expect(result.notes?.find((n) => n.code === "templates_unverified")?.count).toBe(1);
  });

  it("is the page that was given, with the note of a single page, when there is no browser", async () => {
    const { result } = await discover(SPA_SITE(), undefined);
    expect(result.groups.map((g) => g.templateKey)).toEqual(["/"]);
    expect(result.notes?.map((n) => n.code)).toContain("single_page");
    expect(result.notes?.map((n) => n.code)).not.toContain("rendered_links");
  });

  it("does not read a single page in the browser", async () => {
    const port = fakeRendered(SPA_PAGES());
    const { result } = await discover(SPA_SITE(), port, { ...OPTIONS, coverage: "page" });
    expect(port.calls).toEqual([]);
    expect(result.options.map((o) => o.id)).toEqual(["single"]);
  });
});

describe("createUrlDiscovery with a browser: a site that does not need it", () => {
  it("does not use it for a site whose pages have their links", async () => {
    const port = fakeRendered(SPA_PAGES());
    const site = withOrigin(loadSiteDir(SITE_64), ORIGIN);
    const { result } = await discover(site, port);
    expect(port.calls).toEqual([]);
    expect(result.groups).toHaveLength(9);
  });

  it("shares one limit of reads for the whole discovery, each time it is called", async () => {
    const port = fakeRendered(SPA_PAGES());
    const discovery = createUrlDiscovery({
      http: createMemoryHttp(SPA_SITE(), ORIGIN).http,
      rendered: port,
    });
    await discovery.discover(`${ORIGIN}/`, OPTIONS, never);
    const first = port.calls.length;
    await discovery.discover(`${ORIGIN}/`, OPTIONS, never);
    expect(port.calls.length).toBe(first * 2);
  });
});
