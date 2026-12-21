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

describe("parseSitemap: a location with a namespace prefix", () => {
  const NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
  const prefixed = (inner: string, prefix = "s", uri = NS): string =>
    `<${prefix}:urlset xmlns:${prefix}="${uri}">${inner}</${prefix}:urlset>`;

  it("reads <ns:loc> when the prefix is declared with the address of the sitemap protocol", () => {
    const xml = prefixed(
      "<s:url><s:loc>https://example.com/a</s:loc></s:url><s:url><s:loc>https://example.com/b</s:loc></s:url>",
    );
    expect(parseSitemap(xml, 500)).toEqual({
      kind: "urlset",
      locs: ["https://example.com/a", "https://example.com/b"],
      capped: false,
    });
  });

  it("does not read it when the prefix stands for another namespace", () => {
    const xml = prefixed("<s:url><s:loc>https://example.com/a</s:loc></s:url>", "s", "urn:other");
    expect(parseSitemap(xml, 500).locs).toEqual([]);
  });

  it("does not read it when the prefix is not declared at all", () => {
    const xml = `<urlset><url><s:loc>https://example.com/a</s:loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual([]);
  });

  it("does not take the location of an image, a video or another namespace beside it", () => {
    const xml =
      `<urlset xmlns="${NS}" xmlns:s="${NS}" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" ` +
      `xmlns:video="urn:video"><url><s:loc>https://example.com/page</s:loc>` +
      `<image:image><image:loc>https://example.com/photo.jpg</image:loc></image:image>` +
      `<video:video><video:loc>https://example.com/clip.mp4</video:loc></video:video></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/page"]);
  });

  it("reads a plain <loc> and a prefixed one in the same file", () => {
    const xml = `<urlset xmlns:s="${NS}"><url><loc>https://example.com/a</loc></url><url><s:loc>https://example.com/b</s:loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/a", "https://example.com/b"]);
  });

  it("reads the prefixed locations of a sitemap index", () => {
    const xml = `<s:sitemapindex xmlns:s="${NS}"><s:sitemap><s:loc>https://example.com/one.xml</s:loc></s:sitemap></s:sitemapindex>`;
    expect(parseSitemap(xml, 500)).toEqual({
      kind: "index",
      locs: ["https://example.com/one.xml"],
      capped: false,
    });
  });

  it("decodes entities and reads CDATA, as it does without a prefix", () => {
    const xml = prefixed(
      "<s:url><s:loc>https://example.com/?a=1&amp;b=2</s:loc></s:url><s:url><s:loc><![CDATA[https://example.com/c]]></s:loc></s:url>",
    );
    expect(parseSitemap(xml, 500).locs).toEqual([
      "https://example.com/?a=1&b=2",
      "https://example.com/c",
    ]);
  });

  it("stops at the cap and says so", () => {
    const xml = prefixed(
      Array.from(
        { length: 10 },
        (_, n) => `<s:url><s:loc>https://example.com/${String(n)}</s:loc></s:url>`,
      ).join(""),
    );
    const capped = parseSitemap(xml, 4);
    expect(capped.locs).toHaveLength(4);
    expect(capped.capped).toBe(true);
  });

  it("does not let a prefix that is not a name into an expression", () => {
    const xml = `<urlset xmlns:a.b="${NS}" xmlns:x(y="${NS}" xmlns:.="${NS}"><url><a.b:loc>https://example.com/a</a.b:loc></url><url><axb:loc>https://example.com/no</axb:loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/a"]);
  });

  it("reads a prefix that is written with capital letters", () => {
    const xml = `<S:urlset xmlns:S="${NS}"><S:url><S:loc>https://example.com/a</S:loc></S:url></S:urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/a"]);
  });

  it("reads a prefix that an element inside the file declares", () => {
    const xml = `<urlset><url xmlns:s="${NS}"><s:loc>https://example.com/a</s:loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/a"]);
  });

  it("still leaves out a prefix that an element inside declares for another namespace", () => {
    const xml = `<urlset><url xmlns:s="urn:other"><s:loc>https://example.com/a</s:loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual([]);
  });

  it("reads the first prefixes that the root declares, and not hundreds", () => {
    const declared = Array.from({ length: 10 }, (_, n) => `xmlns:p${String(n)}="${NS}"`).join(" ");
    const xml = `<urlset ${declared}><url><p0:loc>https://example.com/first</p0:loc></url><url><p9:loc>https://example.com/last</p9:loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/first"]);
  });

  it("stays linear on prefixed locations that are never closed, and on many prefixes", () => {
    const open = prefixed("<s:loc>".repeat(500_000));
    const many = `<urlset ${Array.from({ length: 60 }, (_, n) => `xmlns:p${String(n)}="${NS}"`).join(" ")}>${"<p1:loc>x".repeat(100_000)}</urlset>`;
    const normal = prefixed("<s:url><s:loc>https://example.com/x</s:loc></s:url>".repeat(100_000));
    expectNoBlowUp(
      () => parseSitemap(open, 500),
      () => parseSitemap(normal, 1_000_000),
    );
    expectNoBlowUp(
      () => parseSitemap(many, 500),
      () => parseSitemap(normal, 1_000_000),
    );
    expect(parseSitemap(open, 500).locs).toEqual([]);
  });
});

describe("parseSitemap: a prefix holds inside the element that declares it", () => {
  const NS = "http://www.sitemaps.org/schemas/sitemap/0.9";

  it("reads two prefixes declared one after the other, each in its own part of the file", () => {
    const xml =
      `<urlset xmlns="${NS}">` +
      `<url xmlns:a="${NS}"><a:loc>https://example.com/first</a:loc></url>` +
      `<url xmlns:b="${NS}"><b:loc>https://example.com/second</b:loc></url>` +
      `</urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual([
      "https://example.com/first",
      "https://example.com/second",
    ]);
  });

  it("follows a prefix that changes its namespace in the middle of the file", () => {
    const xml =
      `<urlset xmlns="${NS}">` +
      `<url xmlns:x="${NS}"><x:loc>https://example.com/page</x:loc></url>` +
      `<url><loc>https://example.com/other</loc><x:image xmlns:x="urn:image"><x:loc>https://example.com/photo.jpg</x:loc></x:image></url>` +
      `<url xmlns:x="${NS}"><x:loc>https://example.com/again</x:loc></url>` +
      `</urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual([
      "https://example.com/page",
      "https://example.com/other",
      "https://example.com/again",
    ]);
  });

  it("does not use a prefix after the element that declared it is closed", () => {
    const xml =
      `<urlset><url xmlns:s="${NS}"><s:loc>https://example.com/in</s:loc></url>` +
      `<url><s:loc>https://example.com/out</s:loc></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/in"]);
  });

  it("lets an element inside declare a prefix again for another namespace, and gives it back when it closes", () => {
    const xml =
      `<s:urlset xmlns:s="${NS}"><s:url><s:loc>https://example.com/a</s:loc>` +
      `<s:extra xmlns:s="urn:other"><s:loc>https://example.com/not-a-page</s:loc></s:extra>` +
      `</s:url><s:url><s:loc>https://example.com/b</s:loc></s:url></s:urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/a", "https://example.com/b"]);
  });

  it("reads a location whose own tag declares its prefix, and not one that is written empty", () => {
    const xml = `<urlset><url><s:loc xmlns:s="${NS}">https://example.com/a</s:loc><s:loc xmlns:s="${NS}"/></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/a"]);
  });

  it("reads a prefix with an underscore, and a closing tag with a space before its end", () => {
    const xml = `<urlset xmlns:_s="${NS}"><url><_s:loc>https://example.com/a</_s:loc ></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual(["https://example.com/a"]);
  });

  it("reads nothing of a location that holds an element or a CDATA that is not closed", () => {
    const xml =
      `<urlset><url><loc><b>https://example.com/a</b></loc></url>` +
      `<url><loc><![CDATA[https://example.com/b</loc></url>` +
      `<url><loc>https://example.com/c</locx></url></urlset>`;
    expect(parseSitemap(xml, 500).locs).toEqual([]);
  });

  it("stays linear on elements that declare prefixes and are never closed", () => {
    const hostile = `<urlset>${`<url xmlns:s="${NS}" xmlns:t="urn:t"><s:loc>x`.repeat(100_000)}</urlset>`;
    const normal = `<urlset xmlns:s="${NS}">${"<url><s:loc>https://example.com/x</s:loc></url>".repeat(100_000)}</urlset>`;
    expectNoBlowUp(
      () => parseSitemap(hostile, 500),
      () => parseSitemap(normal, 1_000_000),
    );
    const cdata = `<urlset>${"<loc><![CDATA[".repeat(200_000)}</urlset>`;
    expectNoBlowUp(
      () => parseSitemap(cdata, 500),
      () => parseSitemap(normal, 1_000_000),
    );
    expect(parseSitemap(cdata, 500).locs).toEqual([]);
  });
});
