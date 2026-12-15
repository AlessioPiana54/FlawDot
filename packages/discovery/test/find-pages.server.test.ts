import { afterEach, describe, expect, it, vi } from "vitest";
import { findPages } from "../src/find-pages.js";
import { createFetchHttpClient } from "../src/fetch-http.js";
import { failure, never } from "./support/errors.js";
import { serveSite } from "./support/serve-site.js";
import { closedOrigin, startServer, type TestServer } from "./support/server.js";
import { SITE_64, SITE_SPA, links, loadSiteDir, redirect } from "./support/site.js";

// Tests that read inputs of megabytes, or start servers, are given more than the default 5 s: a runner that is
// busy with other work (the browser tests) can take several times longer, and slow is not what they check.
vi.setConfig({ testTimeout: 30_000 });

const open: TestServer[] = [];
const track = (server: TestServer): TestServer => {
  open.push(server);
  return server;
};
afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => server.close()));
});

const SITE = loadSiteDir(SITE_64);
const NO_SITEMAP = {
  "/sitemap.xml": null,
  "/sitemap-pages.xml": null,
  "/sitemap-content.xml": null,
};

describe("findPages with the real client, against a server", () => {
  it("coverage page: one GET and nothing else", async () => {
    const server = track(await serveSite(SITE));
    const result = await findPages(
      `${server.origin}/`,
      { coverage: "page", limit: 20 },
      createFetchHttpClient(),
      never,
    );
    expect(result.pages).toHaveLength(1);
    expect(server.requests.map((r) => `${r.method} ${r.url}`)).toEqual(["GET /"]);
  });

  it("finds the 64 pages from the sitemaps, with GET requests to the one origin", async () => {
    const server = track(await serveSite(SITE));
    const result = await findPages(
      `${server.origin}/`,
      { coverage: "site", limit: 20 },
      createFetchHttpClient(),
      never,
    );
    expect(result.totalFound).toBe(64);
    expect(result.origin).toBe(server.origin);
    expect(server.requests.every((r) => r.method === "GET")).toBe(true);
    expect(server.requests.map((r) => r.url)).toEqual([
      "/",
      "/robots.txt",
      "/sitemap.xml",
      "/sitemap-pages.xml",
      "/sitemap-content.xml",
    ]);
  });

  it("finds them by their links when there is no sitemap", async () => {
    const server = track(await serveSite(SITE, NO_SITEMAP));
    const result = await findPages(
      `${server.origin}/`,
      { coverage: "site", limit: 20 },
      createFetchHttpClient(),
      never,
    );
    expect(result.totalFound).toBe(64);
    expect(server.requests.every((r) => r.method === "GET")).toBe(true);
  });

  it("is the one page of a single-page app, and says so", async () => {
    const server = track(await serveSite(loadSiteDir(SITE_SPA)));
    const result = await findPages(
      `${server.origin}/`,
      { coverage: "site", limit: 20 },
      createFetchHttpClient(),
      never,
    );
    expect(result.pages).toHaveLength(1);
    expect(result.notes.map((n) => n.code)).toEqual(["no_sitemap", "single_page"]);
  });

  describe("redirects", () => {
    it("an address that redirects to another origin is an error that names it, and the other origin is not asked", async () => {
      const other = track(await startServer((_req, res) => res.end("other")));
      const server = track(await serveSite(SITE, { "/": redirect(`${other.origin}/there`) }));

      const error = await failure(
        findPages(
          `${server.origin}/`,
          { coverage: "site", limit: 20 },
          createFetchHttpClient(),
          never,
        ),
      );

      expect(error.code).toBe("INVALID_INPUT");
      expect(error.message).toBe(
        `${server.origin} redirects to ${other.origin}: use that address.`,
      );
      expect(other.requests).toHaveLength(0);
    });

    it("a page of the site that redirects to another origin is left out, and the other origin is not asked", async () => {
      const other = track(await startServer((_req, res) => res.end("other")));
      const server = track(
        await serveSite(SITE, {
          ...NO_SITEMAP,
          "/": links("/ok", "/away"),
          "/ok": links(),
          "/away": redirect(`${other.origin}/there`),
        }),
      );

      const result = await findPages(
        `${server.origin}/`,
        { coverage: "site", limit: 20 },
        createFetchHttpClient(),
        never,
      );

      expect(result.pages.map((p) => p.url).sort()).toEqual([
        `${server.origin}/`,
        `${server.origin}/ok`,
      ]);
      expect(other.requests).toHaveLength(0);
    });

    it("a redirect that stays on the origin is followed to where the page is", async () => {
      const server = track(await serveSite(SITE, { "/start": redirect("/about") }));
      const result = await findPages(
        `${server.origin}/start`,
        { coverage: "page", limit: 20 },
        createFetchHttpClient(),
        never,
      );
      expect(result.entry).toBe(`${server.origin}/about`);
    });
  });

  describe("failures of the first request", () => {
    it("UNREACHABLE for a port where nothing listens", async () => {
      const origin = await closedOrigin();
      const error = await failure(
        findPages(
          `${origin}/x?token=SECRET`,
          { coverage: "site", limit: 20 },
          createFetchHttpClient(),
          never,
        ),
      );
      expect(error.code).toBe("UNREACHABLE");
      expect(JSON.stringify(error.toShape())).not.toContain("SECRET");
    });

    it("TIMEOUT for a server that does not answer", async () => {
      const server = track(await serveSite(SITE));
      const error = await failure(
        findPages(
          `${server.origin}/__hang`,
          { coverage: "page", limit: 20 },
          createFetchHttpClient({ timeoutMs: 100 }),
          never,
        ),
      );
      expect(error.code).toBe("TIMEOUT");
    });

    it("a page of the site that does not answer in time is left out, and the search goes on", async () => {
      const server = track(
        await serveSite(SITE, { ...NO_SITEMAP, "/": links("/ok", "/__hang"), "/ok": links() }),
      );
      const result = await findPages(
        `${server.origin}/`,
        { coverage: "site", limit: 20 },
        createFetchHttpClient({ timeoutMs: 150 }),
        never,
      );
      expect(result.pages.map((p) => p.url).sort()).toEqual([
        `${server.origin}/`,
        `${server.origin}/ok`,
      ]);
      expect(result.notes).toContainEqual(
        expect.objectContaining({ code: "pages_unreadable", count: 1 }),
      );
    });
  });
});
