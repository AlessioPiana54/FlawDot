import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { createUrlDiscovery } from "../src/discover.js";
import { createFetchHttpClient } from "../src/fetch-http.js";
import { findPages } from "../src/find-pages.js";
import { serveSite } from "../test/support/serve-site.js";
import { SITE_64, html, links, loadSiteDir, xml, type Site } from "../test/support/site.js";

// B1 and B2 of docs/CONSTRAINTS.md section 4: discovery of one page takes less than 1 s, and discovery of 200 URLs on a
// local fixture less than 10 s. The client is the real one, against a server on the loopback: no network.
//
// The times are written to bench-results/B1.json and B2.json, and scripts/bench-gate.mjs compares them with the limits
// of scripts/bench-limits.json. This file only measures.
const RUNS = 5;
const never = new AbortController().signal;

const write = (id: string, samplesMs: Record<string, number[]>): void => {
  const folder = fileURLToPath(new URL("../../../bench-results/", import.meta.url));
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}${id}.json`, `${JSON.stringify({ id, samplesMs }, null, 2)}\n`);
};

async function sample(work: () => Promise<unknown>): Promise<number[]> {
  await work(); // the first run pays for loading the code, and for the first connection
  const times: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    const started = performance.now();
    await work();
    times.push(Math.round(performance.now() - started));
  }
  return times;
}

test("B1: discovery of one page", async () => {
  const server = await serveSite(loadSiteDir(SITE_64));
  try {
    const http = createFetchHttpClient();
    const times = await sample(async () => {
      const result = await findPages(
        `${server.origin}/`,
        { coverage: "page", limit: 20 },
        http,
        never,
      );
      expect(result.pages).toHaveLength(1);
    });
    write("B1", { "single-page": times });
  } finally {
    await server.close();
  }
}, 60_000);

test("B2: discovery of 200 URLs", async () => {
  const COUNT = 200;
  const paths = Array.from({ length: COUNT - 1 }, (_, n) => `/page-${String(n)}`);
  const pages: Site = new Map();
  for (const path of paths) pages.set(path, links("/", ...paths.slice(0, 5)));

  // With a sitemap of 200 addresses.
  const withSitemap: Site = new Map(pages);
  withSitemap.set("/", links(...paths.slice(0, 10)));
  withSitemap.set(
    "/sitemap.xml",
    xml(
      `<urlset>${["/", ...paths].map((path) => `<url><loc>{{ORIGIN}}${path}</loc></url>`).join("")}</urlset>`,
    ),
  );
  // Without one: the links of a page lead to all the others, and each answer takes a few milliseconds, as a real site's does.
  const withLinks: Site = new Map(pages);
  withLinks.set("/", links(...paths));

  // 200 pages in templates, listed by a sitemap: the grouping reads 3 pages of each template with more than one page, and
  // the worst case has more templates than it reads (100 of 2 pages: it stops at 60 reads, a group whole or not at all).
  const structured = (name: string): string =>
    `<html lang="en"><body><header><nav><a href="/">home</a></nav></header><main><article><h1>${name}</h1></article></main></body></html>`;
  const templated = (templates: number): Site => {
    const per = Math.floor(COUNT / templates);
    const site: Site = new Map();
    const listed: string[] = ["/"];
    for (let t = 0; t < templates; t += 1) {
      for (let n = 0; n < per; n += 1) {
        const path = `/t${String(t)}/p${String(n)}`;
        site.set(path, { body: structured(path) });
        listed.push(path);
      }
    }
    site.set("/", html(`<a href="${listed[1] ?? "/"}">first</a>`));
    site.set(
      "/sitemap.xml",
      xml(
        `<urlset>${listed.map((path) => `<url><loc>{{ORIGIN}}${path}</loc></url>`).join("")}</urlset>`,
      ),
    );
    return site;
  };

  const groupingServer = await serveSite(templated(10), {}, 5);
  const worstServer = await serveSite(templated(100), {}, 5);
  const sitemapServer = await serveSite(withSitemap, {}, 5);
  const linksServer = await serveSite(withLinks, {}, 5);
  try {
    const http = createFetchHttpClient();
    const sitemapTimes = await sample(async () => {
      const result = await findPages(
        `${sitemapServer.origin}/`,
        { coverage: "site", limit: 20 },
        http,
        never,
      );
      expect(result.totalFound).toBe(COUNT);
    });
    // The same sitemap, with the pages of the first level downloaded only to count who links to whom.
    const sampledTimes = await sample(async () => {
      const result = await findPages(
        `${sitemapServer.origin}/`,
        { coverage: "site", limit: 20, countInLinks: true },
        http,
        never,
      );
      expect(result.totalFound).toBe(COUNT);
      expect(result.pages.some((page) => page.inLinks > 1)).toBe(true);
    });
    const crawlTimes = await sample(async () => {
      const result = await findPages(
        `${linksServer.origin}/`,
        { coverage: "site", limit: 20 },
        http,
        never,
      );
      expect(result.totalFound).toBe(COUNT);
    });
    const discovery = createUrlDiscovery({ http });
    const discover = (origin: string) =>
      discovery.discover(
        `${origin}/`,
        { coverage: "site", viewports: ["desktop", "mobile"], ai: { kind: "none" }, limit: 20 },
        never,
      );
    const groupingTimes = await sample(async () => {
      const result = await discover(groupingServer.origin);
      expect(result.totalFound).toBe(201);
      expect(result.groups.length).toBeGreaterThanOrEqual(10);
    });
    const worstTimes = await sample(async () => {
      const result = await discover(worstServer.origin);
      expect(result.totalFound).toBe(201);
      expect(result.notes?.map((note) => note.code)).toContain("templates_unverified");
    });
    write("B2", {
      "sitemap-200": sitemapTimes,
      "sitemap-200-sampled": sampledTimes,
      "crawl-200": crawlTimes,
      "grouping-200": groupingTimes,
      "grouping-200-worst": worstTimes,
    });
  } finally {
    await groupingServer.close();
    await worstServer.close();
    await sitemapServer.close();
    await linksServer.close();
  }
}, 120_000);
