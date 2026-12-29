import type { DiscoverOptions, DiscoverProgress, RenderedPage } from "@flawdot/core-model";
import { describe, expect, it, vi } from "vitest";
import { createUrlDiscovery } from "../src/discover.js";
import { never } from "./support/errors.js";
import { fakeRendered } from "./support/fake-rendered.js";
import { ORIGIN, createMemoryHttp } from "./support/memory-http.js";
import type { Page, Site } from "./support/site.js";

vi.setConfig({ testTimeout: 30_000 });

const at = (path: string): string => `${ORIGIN}${path}`;
const SHELL: Page = {
  body: '<!doctype html><html lang="en"><body><div id="app"></div><script src="/app.js"></script></body></html>',
};
const site = (): Site =>
  new Map<string, Page>([
    ["/robots.txt", { status: 404, body: "" }],
    ["/", SHELL],
    ["/about", SHELL],
  ]) as Site;
const drawn = (path: string, links: string[]): RenderedPage => ({
  links: links.map(at),
  finalUrl: at(path),
  html: '<html lang="en"><body><main><h1>x</h1></main></body></html>',
});

const OPTIONS: DiscoverOptions = {
  coverage: "site",
  viewports: ["desktop"],
  ai: { kind: "none" },
  limit: 20,
};

describe("the progress of a discovery", () => {
  it("says it is on the pages, then in the browser with the count, then on the templates", async () => {
    const seen: DiscoverProgress[] = [];
    const port = fakeRendered({
      [at("/")]: drawn("/", ["/about"]),
      [at("/about")]: drawn("/about", []),
    });
    await createUrlDiscovery({
      http: createMemoryHttp(site(), ORIGIN).http,
      rendered: port,
    }).discover(`${ORIGIN}/`, { ...OPTIONS, onProgress: (p) => seen.push(p) }, never);
    expect(seen[0]).toEqual({ step: "pages" });
    expect(seen.at(-1)).toEqual({ step: "templates" });
    const browser = seen.filter((p) => p.step === "browser");
    expect(browser.length).toBeGreaterThan(0);
    expect(browser[0]).toMatchObject({ step: "browser", done: 1 });
    expect(browser.every((p) => p.step === "browser" && p.total >= p.done)).toBe(true);
  });

  it("is not needed, and a listener that fails does not stop the search", async () => {
    const quiet = await createUrlDiscovery({
      http: createMemoryHttp(site(), ORIGIN).http,
    }).discover(`${ORIGIN}/`, OPTIONS, never);
    const loud = await createUrlDiscovery({
      http: createMemoryHttp(site(), ORIGIN).http,
    }).discover(
      `${ORIGIN}/`,
      {
        ...OPTIONS,
        onProgress: () => {
          throw new Error("the screen is gone");
        },
      },
      never,
    );
    expect(loud).toEqual(quiet);
  });

  it("only says that it looks at the page for a single page", async () => {
    const seen: DiscoverProgress[] = [];
    await createUrlDiscovery({ http: createMemoryHttp(site(), ORIGIN).http }).discover(
      `${ORIGIN}/`,
      { ...OPTIONS, coverage: "page", onProgress: (p) => seen.push(p) },
      never,
    );
    expect(seen).toEqual([{ step: "pages" }]);
  });
});
