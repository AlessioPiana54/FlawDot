import { describe, expect, it } from "vitest";
import { isPageLike, normalizeUrl } from "../src/normalize.js";

const BASE = "https://example.com/dir/page";
const ORIGIN = "https://example.com";

describe("normalizeUrl", () => {
  it.each([
    ["/a", "https://example.com/a"],
    ["b", "https://example.com/dir/b"],
    ["https://example.com/a#section", "https://example.com/a"],
    ["https://example.com/a/", "https://example.com/a"],
    ["https://example.com/a///", "https://example.com/a"],
    ["https://example.com/", "https://example.com/"],
    ["https://example.com", "https://example.com/"],
    ["HTTPS://EXAMPLE.COM/A", "https://example.com/A"],
    ["https://example.com:443/a", "https://example.com/a"],
    ["https://example.com/a?utm_source=x&utm_Medium=y&fbclid=z&gclid=w", "https://example.com/a"],
    ["https://example.com/a?id=1&utm_campaign=x", "https://example.com/a?id=1"],
    ["https://example.com/a?b=2&a=1", "https://example.com/a?a=1&b=2"],
    ["https://example.com/a/?q=1#x", "https://example.com/a?q=1"],
  ])("%s -> %s", (raw, expected) => {
    expect(normalizeUrl(raw, BASE)).toBe(expected);
  });

  it("is idempotent", () => {
    for (const raw of ["/a/?b=2&a=1&utm_x=1#f", "https://example.com/x y?q=a b", "/é?ü=1"]) {
      const once = normalizeUrl(raw, BASE);
      expect(once).not.toBeNull();
      expect(normalizeUrl(once as string, BASE)).toBe(once);
    }
  });

  it("keeps tracking-like names that are not tracking", () => {
    expect(normalizeUrl("/a?utmx=1&gclid2=2&fbclidx=3", BASE)).toBe(
      "https://example.com/a?fbclidx=3&gclid2=2&utmx=1",
    );
  });

  it.each([
    ["mailto:a@b.c"],
    ["javascript:void(0)"],
    ["data:text/html,<p>"],
    ["file:///etc/passwd"],
    ["ftp://example.com/a"],
    ["tel:+391234"],
    ["http://"],
    ["https://user:pass@example.com/a"],
    ["https://user@example.com/a"],
    ["https://example.com/" + "a".repeat(3000)],
    ["https://example.com/" + "a/".repeat(25)],
  ])("refuses %s", (raw) => {
    expect(normalizeUrl(raw, BASE)).toBeNull();
  });

  describe("with an origin", () => {
    it("gives the address when it is on the origin, and null when it is not", () => {
      expect(normalizeUrl("/a", BASE, ORIGIN)).toBe("https://example.com/a");
      expect(normalizeUrl("https://other.test/a", BASE, ORIGIN)).toBeNull();
    });

    it.each([
      ["//evil.test/a"],
      ["http://example.com/a"], // another scheme is another origin
      ["https://example.com:8443/a"],
      ["https://www.example.com/a"],
      ["https://example.com.evil.test/a"],
      ["https://localhost.evil.test/a"],
      ["https://example.com@evil.test/a"],
      ["https://evil.test/https://example.com/a"],
    ])("refuses %s", (raw) => {
      expect(normalizeUrl(raw, BASE, ORIGIN)).toBeNull();
    });

    it("compares the origin as the address is written in lower case", () => {
      expect(normalizeUrl("https://EXAMPLE.com/a", BASE, ORIGIN)).toBe("https://example.com/a");
    });
  });
});

describe("isPageLike", () => {
  it.each([
    "https://example.com/",
    "https://example.com/about",
    "https://example.com/blog/post.html",
    "https://example.com/index.php",
    "https://example.com/v1.2/release",
    "https://example.com/a?file=x.pdf",
  ])("%s is a page", (url) => {
    expect(isPageLike(url)).toBe(true);
  });

  it.each([
    "https://example.com/files/a.pdf",
    "https://example.com/img/logo.PNG",
    "https://example.com/app.js",
    "https://example.com/style.css",
    "https://example.com/data.json",
    "https://example.com/feed.xml",
    "https://example.com/video.mp4",
    "https://example.com/archive.zip",
    "https://example.com/font.woff2",
  ])("%s is not", (url) => {
    expect(isPageLike(url)).toBe(false);
  });
});
