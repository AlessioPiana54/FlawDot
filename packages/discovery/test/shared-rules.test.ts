import { describe, expect, it } from "vitest";
import { normalizeLinks, pageLinks } from "../src/sources.js";

const ORIGIN = "https://site.test";

describe("normalizeLinks", () => {
  it("keeps the addresses of pages on the origin, normalized, in the order they come, with no duplicate", () => {
    expect(
      normalizeLinks(
        ["/b", "/a/", "https://site.test/b#x", "/a?utm_source=x", "c"],
        `${ORIGIN}/dir/page`,
        ORIGIN,
      ),
    ).toEqual([`${ORIGIN}/b`, `${ORIGIN}/a`, `${ORIGIN}/dir/c`]);
  });

  it("leaves out whatever is not a page of this site", () => {
    expect(
      normalizeLinks(
        [
          "//evil.example/x",
          "https://other.test/page",
          "http://site.test/other-scheme",
          "javascript:alert(1)",
          "mailto:a@b.test",
          "tel:123",
          "data:text/html,x",
          "https://user:pw@site.test/credentials",
          "/file.pdf",
          "/image.PNG",
          `/${"a".repeat(2100)}`,
          `/${Array.from({ length: 25 }, () => "s").join("/")}`,
          "/ok",
        ],
        `${ORIGIN}/`,
        ORIGIN,
      ),
    ).toEqual([`${ORIGIN}/ok`]);
  });

  it("is what pageLinks does with the links of an HTML text", () => {
    const html =
      '<a href="/a">a</a><a href="https://other.test/x">x</a><a href="/a#f">again</a><a href="/f.zip">f</a>';
    expect(pageLinks(html, `${ORIGIN}/`, ORIGIN)).toEqual([`${ORIGIN}/a`]);
    expect(
      normalizeLinks(["/a", "https://other.test/x", "/a#f", "/f.zip"], `${ORIGIN}/`, ORIGIN),
    ).toEqual(pageLinks(html, `${ORIGIN}/`, ORIGIN));
  });

  it("takes an iterable, and gives nothing for nothing", () => {
    expect(normalizeLinks(new Set(["/a", "/b"]), `${ORIGIN}/`, ORIGIN)).toEqual([
      `${ORIGIN}/a`,
      `${ORIGIN}/b`,
    ]);
    expect(normalizeLinks([], `${ORIGIN}/`, ORIGIN)).toEqual([]);
  });
});
