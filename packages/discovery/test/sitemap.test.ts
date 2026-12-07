import { describe, expect, it, vi } from "vitest";
import { parseSitemap } from "../src/sitemap.js";
import { expectNoBlowUp } from "./support/budget.js";

// Tests that read inputs of megabytes, or start servers, are given more than the default 5 s: a runner that is
// busy with other work (the browser tests) can take several times longer, and slow is not what they check.
vi.setConfig({ testTimeout: 30_000 });

const URLSET = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc><lastmod>2026-01-01</lastmod></url>
  <url><loc>
    https://example.com/about
  </loc></url>
</urlset>`;

const INDEX = `<?xml version="1.0"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>https://example.com/sitemap-a.xml</loc></sitemap>
  <sitemap><loc>https://example.com/sitemap-b.xml</loc></sitemap>
</sitemapindex>`;

describe("parseSitemap", () => {
  it("reads the locations of a urlset, trimmed", () => {
    expect(parseSitemap(URLSET, 500)).toEqual({
      kind: "urlset",
      locs: ["https://example.com/", "https://example.com/about"],
      capped: false,
    });
  });

  it("reads the children of a sitemap index", () => {
    expect(parseSitemap(INDEX, 500)).toEqual({
      kind: "index",
      locs: ["https://example.com/sitemap-a.xml", "https://example.com/sitemap-b.xml"],
      capped: false,
    });
  });

  it("decodes entities and reads CDATA", () => {
    const xml = `<urlset><url><loc>https://example.com/a?x=1&amp;y=2</loc></url><url><loc><![CDATA[https://example.com/b?x=1&y=2]]></loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual([
      "https://example.com/a?x=1&y=2",
      "https://example.com/b?x=1&y=2",
    ]);
  });

  it("does not take the location of an image, a video or an alternate for a page", () => {
    const xml = `<urlset xmlns:image="i" xmlns:xhtml="x"><url><loc>https://example.com/p</loc>
      <image:image><image:loc>https://example.com/i.png</image:loc></image:image>
      <xhtml:link rel="alternate" href="https://example.com/it/p"/></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/p"]);
  });

  it("knows the kind by the root, and reads nothing of a document that is not a sitemap", () => {
    const html = `<!doctype html><html><body><loc>https://example.com/x</loc></body></html>`;
    expect(parseSitemap(html, 500)).toEqual({ kind: "unknown", locs: [], capped: false });
    expect(parseSitemap("", 500)).toEqual({ kind: "unknown", locs: [], capped: false });
  });

  it("accepts a root with a namespace prefix", () => {
    const xml = `<sm:urlset xmlns:sm="s"><sm:url><loc>https://example.com/a</loc></sm:url></sm:urlset>`;
    expect(parseSitemap(xml, 500).kind).toBe("urlset");
  });

  it("gives at most the cap, and says so when there are more", () => {
    const xml = `<urlset>${Array.from({ length: 10 }, (_, n) => `<url><loc>https://example.com/${String(n)}</loc></url>`).join("")}</urlset>`;
    const capped = parseSitemap(xml, 4);
    expect(capped.locs).toHaveLength(4);
    expect(capped.capped).toBe(true);
    const exact = parseSitemap(xml, 10);
    expect(exact.locs).toHaveLength(10);
    expect(exact.capped).toBe(false);
  });

  it("skips an empty location", () => {
    expect(
      parseSitemap(`<urlset><url><loc>  </loc></url><url><loc/></url></urlset>`, 5).locs,
    ).toEqual([]);
  });

  describe("on hostile input", () => {
    it("does not expand an entity that a doctype defines", () => {
      const lol = (n: number): string =>
        `<!ENTITY lol${String(n)} "${`&lol${String(n - 1)};`.repeat(10)}">`;
      const xml = `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol0 "lol">${Array.from({ length: 9 }, (_, n) => lol(n + 1)).join("")}]><urlset><url><loc>&lol9;</loc></url></urlset>`;
      const result = parseSitemap(xml, 500);
      expect(result.locs).toEqual(["&lol9;"]); // it stays what it is: the caller finds that it is not an address
    });

    it("stops early on a huge list", () => {
      const xml = `<urlset>${"<url><loc>https://example.com/x</loc></url>".repeat(250_000)}</urlset>`;
      const result = parseSitemap(xml, 500);
      expect(result.locs).toHaveLength(500);
      expect(result.capped).toBe(true);
    });

    it("stays linear on a location that is never closed", () => {
      const xml = `<urlset>${"<loc>".repeat(500_000)}</urlset>`;
      const normal = `<urlset>${"<url><loc>https://example.com/x</loc></url>".repeat(100_000)}</urlset>`;
      expectNoBlowUp(
        () => parseSitemap(xml, 500),
        () => parseSitemap(normal, 1_000_000),
      );
      expect(parseSitemap(xml, 500).locs).toEqual([]);
    });
  });
});
