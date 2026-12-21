import { describe, expect, it } from "vitest";
import { getSameOrigin, type HttpClient, type HttpResponse } from "../src/http.js";
import { extractLinks, runsScript } from "../src/links.js";
import { scanTags } from "../src/markup.js";
import { MAX_SEGMENTS, isRoutedAddress, normalizeUrl } from "../src/normalize.js";
import { templatePatterns } from "../src/pattern.js";
import { never } from "./support/errors.js";

// The pages of a router with a hash (`#/page`) are pages, and so are the links of an `<svg>`.

const BASE = "https://example.com/dir/page";
const ORIGIN = "https://example.com";

describe("normalizeUrl: the route of a router with a hash", () => {
  it.each([
    ["/#/about", "https://example.com/#/about"],
    ["/#!/about", "https://example.com/#!/about"],
    ["/#/about/", "https://example.com/#/about"],
    ["/#/blog/a//", "https://example.com/#/blog/a"],
    ["/x/?b=2&a=1#/p?q=1", "https://example.com/x?a=1&b=2#/p?q=1"],
    ["/#/p/?q=1", "https://example.com/#/p?q=1"],
    ["/#/?q=1", "https://example.com/#/?q=1"],
    ["#/about", "https://example.com/dir/page#/about"],
  ])("keeps %s as %s", (raw, expected) => {
    expect(normalizeUrl(raw, BASE, ORIGIN)).toBe(expected);
  });

  it.each([
    ["/#/", "https://example.com/"],
    ["/#!/", "https://example.com/"],
    ["/#/?", "https://example.com/"],
    ["/a#top", "https://example.com/a"],
    ["/a#!top", "https://example.com/a"],
    ["/a#", "https://example.com/a"],
  ])("drops a fragment that is no route: %s", (raw, expected) => {
    expect(normalizeUrl(raw, BASE, ORIGIN)).toBe(expected);
  });

  it("is idempotent with a route", () => {
    for (const raw of ["/#/a/b/", "/#!/x?y=1", "/q?b=1&a=2#/r/"]) {
      const once = normalizeUrl(raw, BASE) as string;
      expect(normalizeUrl(once, BASE)).toBe(once);
    }
  });

  it("counts the depth and the length of the route", () => {
    const deep = `/a/#/${"b/".repeat(MAX_SEGMENTS)}`;
    expect(normalizeUrl(deep, BASE)).toBeNull();
    expect(normalizeUrl(`/a#/${"b/".repeat(MAX_SEGMENTS - 1)}`, BASE)).not.toBeNull();
    expect(normalizeUrl(`/#/${"x".repeat(2100)}`, BASE)).toBeNull();
  });

  it("tells the address of a route from the others", () => {
    expect(isRoutedAddress("https://example.com/#/about")).toBe(true);
    expect(isRoutedAddress("https://example.com/app#!/about")).toBe(true);
    expect(isRoutedAddress("https://example.com/#top")).toBe(false);
    expect(isRoutedAddress("https://example.com/about")).toBe(false);
  });
});

describe("templatePatterns: the routes of a router with a hash", () => {
  const patterns = (paths: string[], languages?: Set<string>): Record<string, string> =>
    Object.fromEntries(
      [
        ...templatePatterns(
          paths.map((p) => `${ORIGIN}${p}`),
          languages,
        ),
      ].map(([url, pattern]) => [url.slice(ORIGIN.length), pattern]),
    );

  it("follows the rule of the templates inside the route, as in a path", () => {
    expect(
      patterns([
        "/",
        "/#/about",
        "/#/pricing",
        "/#/blog/a",
        "/#/blog/b",
        "/#/item/12",
        "/#/item/13",
      ]),
    ).toEqual({
      "/": "/",
      "/#/about": "/#/about",
      "/#/pricing": "/#/pricing",
      "/#/blog/a": "/#/blog/:slug",
      "/#/blog/b": "/#/blog/:slug",
      "/#/item/12": "/#/item/:id",
      "/#/item/13": "/#/item/:id",
    });
  });

  it("keeps the route of an app under a folder apart from the pages of that folder", () => {
    expect(patterns(["/app/x", "/app/y", "/app#/a", "/app#/b", "/app#!/c"])).toEqual({
      "/app/x": "/app/:slug",
      "/app/y": "/app/:slug",
      "/app#/a": "/app/#/a",
      "/app#/b": "/app/#/b",
      "/app#!/c": "/app/#!/c",
    });
  });

  it("reads a language at the start of a route, and the names of the query of a route", () => {
    expect(
      patterns(
        ["/#/en/about", "/#/en/team", "/#/search?q=1", "/#/search?q=2&p=3"],
        new Set(["en"]),
      ),
    ).toEqual({
      "/#/en/about": "/#/en/about",
      "/#/en/team": "/#/en/team",
      "/#/search?q=1": "/#/search?q",
      "/#/search?q=2&p=3": "/#/search?p&q",
    });
  });
});

describe("extractLinks: the links of an svg and of a router", () => {
  const PAGE = "https://example.com/";

  it("finds an <a> of an svg with href or xlink:href, href first", () => {
    const html =
      '<svg><a href="/plain">x</a><a xlink:href="/old">y</a><a href="/both" xlink:href="/not">z</a></svg>' +
      '<svg/><a xlink:href="/outside">o</a>';
    expect(extractLinks(html, PAGE)).toEqual([
      "https://example.com/plain",
      "https://example.com/old",
      "https://example.com/both",
    ]);
  });

  it("knows where an svg ends, also inside another one", () => {
    const html =
      '<svg><svg></svg><a xlink:href="/in">a</a></svg><a xlink:href="/out">b</a></svg><a xlink:href="/out2">c</a>';
    expect(extractLinks(html, PAGE)).toEqual(["https://example.com/in"]);
  });

  it("keeps a link to a route of a router with a hash, and leaves out a place in the page", () => {
    expect(
      extractLinks(
        '<a href="#/about">a</a><a href="#!/x">b</a><a href="#top">c</a><a href="#">d</a>',
        PAGE,
      ),
    ).toEqual(["https://example.com/#/about", "https://example.com/#!/x"]);
  });
});

describe("runsScript", () => {
  it.each([
    ["<script>1</script>", true],
    ['<script type="module"></script>', true],
    ['<script type="TEXT/JavaScript; charset=utf-8"></script>', true],
    ['<script type="application/ecmascript"></script>', true],
    ['<img src="x" onerror="go()">', true],
    ['<script type="application/ld+json">{}</script><script type="text/template"></script>', false],
    ['<a href="/a">a</a><p data-onload="1">x</p>', false],
    ["", false],
  ])("%s runs a script: %s", (html, expected) => {
    expect(runsScript(html)).toBe(expected);
  });
});

describe("scanTags: the end of a tag, a tag closed in itself, and the names of XML", () => {
  it("gives where a tag ends and whether it closes itself", () => {
    const html = '<a href="/x">t</a><br/><img src=x />';
    const tags = [...scanTags(html)].map((t) => [t.name, t.closing, t.selfClosing, t.end]);
    expect(tags).toEqual([
      ["a", false, false, 13],
      ["a", true, false, 18],
      ["br", false, true, 23],
      ["img", false, true, 36],
    ]);
  });

  it("reads `.` and `_` in a name only as XML, where no element hides its content", () => {
    const xml = "<_a.b:loc>x</_a.b:loc><title><b></b></title>";
    expect([...scanTags(xml)].map((t) => t.name)).toEqual(["title", "title"]);
    expect([...scanTags(xml, { xml: true })].map((t) => t.name)).toEqual([
      "_a.b:loc",
      "_a.b:loc",
      "title",
      "b",
      "b",
      "title",
    ]);
  });
});

describe("getSameOrigin: the route of the address through a redirect", () => {
  const answer = (url: string, status: number, location: string | null): HttpResponse => ({
    status,
    url,
    contentType: "text/html",
    body: "",
    location,
    truncated: false,
  });

  it("keeps the fragment when the redirect gives none, and takes the one that it gives", async () => {
    const asked: string[] = [];
    const http: HttpClient = {
      get: async (url) => {
        asked.push(url);
        const { pathname } = new URL(url);
        if (pathname === "/a") return answer(url, 301, "/b");
        if (pathname === "/b") return answer(url, 302, "/c#/other");
        return answer(url, 200, null);
      },
    };
    const followed = await getSameOrigin(http, `${ORIGIN}/a#/route`, ORIGIN, never);
    expect(followed).toMatchObject({ kind: "ok", finalUrl: `${ORIGIN}/c#/other` });
    expect(asked).toEqual([`${ORIGIN}/a#/route`, `${ORIGIN}/b#/route`, `${ORIGIN}/c#/other`]);
  });
});
