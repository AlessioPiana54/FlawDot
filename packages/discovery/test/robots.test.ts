import { describe, expect, it, vi } from "vitest";
import { parseRobots } from "../src/robots.js";
import { expectNoBlowUp } from "./support/budget.js";

// Tests that read inputs of megabytes, or start servers, are given more than the default 5 s: a runner that is
// busy with other work (the browser tests) can take several times longer, and slow is not what they check.
vi.setConfig({ testTimeout: 30_000 });

describe("parseRobots: the sitemaps", () => {
  it("gives the Sitemap lines, wherever they are, in any case, and skips the empty one", () => {
    const text = `Sitemap: https://example.com/sitemap.xml
User-agent: *
Disallow: /private
SITEMAP:https://example.com/other.xml
Sitemap:
sitemap: not even a url`;
    expect(parseRobots(text).sitemaps).toEqual([
      "https://example.com/sitemap.xml",
      "https://example.com/other.xml",
      "not even a url",
    ]);
  });

  it("gives nothing for a file that is not a robots.txt (a page of a single-page app)", () => {
    const html = "<!doctype html><html><body>hello</body></html>";
    const robots = parseRobots(html);
    expect(robots.sitemaps).toEqual([]);
    expect(robots.isDisallowed("/anything")).toBe(false);
  });
});

describe("parseRobots: the rules", () => {
  const rules = (text: string) => parseRobots(text);

  it("disallows what a rule of the group * matches, by prefix", () => {
    const robots = rules("User-agent: *\nDisallow: /docs");
    expect(robots.isDisallowed("/docs")).toBe(true);
    expect(robots.isDisallowed("/docs/a")).toBe(true);
    expect(robots.isDisallowed("/docs-old")).toBe(true); // a prefix is a prefix
    expect(robots.isDisallowed("/documents")).toBe(false);
    expect(robots.isDisallowed("/blog")).toBe(false);
  });

  it("allows everything when Disallow is empty, and when there is no group for us", () => {
    expect(rules("User-agent: *\nDisallow:").isDisallowed("/x")).toBe(false);
    expect(rules("User-agent: googlebot\nDisallow: /").isDisallowed("/x")).toBe(false);
  });

  it("lets the longest rule win, and Allow win a tie", () => {
    const robots = rules(
      "User-agent: *\nDisallow: /docs\nAllow: /docs/public\nDisallow: /docs/public/secret",
    );
    expect(robots.isDisallowed("/docs/x")).toBe(true);
    expect(robots.isDisallowed("/docs/public/x")).toBe(false);
    expect(robots.isDisallowed("/docs/public/secret/x")).toBe(true);
    expect(rules("User-agent: *\nDisallow: /a\nAllow: /a").isDisallowed("/a")).toBe(false);
  });

  it("lets the longest rule win whatever the order of the rules", () => {
    const robots = rules("User-agent: *\nAllow: /a/b\nDisallow: /a");
    expect(robots.isDisallowed("/a/b/c")).toBe(false); // the shorter rule comes last, and does not win
    expect(robots.isDisallowed("/a/x")).toBe(true);
  });

  it("understands * and $", () => {
    const robots = rules("User-agent: *\nDisallow: /*.pdf$\nDisallow: /tmp*/cache\nAllow: /$");
    expect(robots.isDisallowed("/files/a.pdf")).toBe(true);
    expect(robots.isDisallowed("/files/a.pdf?x=1")).toBe(false);
    expect(robots.isDisallowed("/tmp123/cache")).toBe(true);
    expect(robots.isDisallowed("/tmp/other")).toBe(false);
    expect(robots.isDisallowed("/")).toBe(false);
  });

  it("applies the rules to the path with its query", () => {
    expect(rules("User-agent: *\nDisallow: /*?session=").isDisallowed("/a?session=1")).toBe(true);
  });

  it("reads a group of several agents, and a group of our own before the group *", () => {
    const text = `User-agent: googlebot
User-agent: *
Disallow: /a

User-agent: flawdot
Disallow: /b`;
    const robots = rules(text);
    expect(robots.isDisallowed("/b")).toBe(true);
    expect(robots.isDisallowed("/a")).toBe(false); // the group of FlawDot is the only one that counts
  });

  it("takes comments, blank lines, CRLF and spaces in its stride", () => {
    const robots = rules("# robots\r\nUser-agent : *  # all\r\n\r\nDisallow : /x # no\r\n");
    expect(robots.isDisallowed("/x")).toBe(true);
  });

  it("counts the rules that disallow, so the caller can tell if there is something to say", () => {
    expect(rules("User-agent: *\nDisallow: /a").hasDisallow).toBe(true);
    expect(rules("User-agent: *\nDisallow:\nAllow: /a").hasDisallow).toBe(false);
    expect(rules("User-agent: other\nDisallow: /a").hasDisallow).toBe(false);
  });

  describe("on hostile input it stays linear", () => {
    it("a pattern made for backtracking", () => {
      const robots = rules(`User-agent: *\nDisallow: /${"*a".repeat(500)}b`);
      const path = `/${"a".repeat(100_000)}`;
      const plain = rules("User-agent: *\nDisallow: /a*b");
      expectNoBlowUp(
        () => robots.isDisallowed(path),
        () => plain.isDisallowed(path),
      );
      expect(robots.isDisallowed(path)).toBe(false);
    });

    it("a file of 5 MB is cut", () => {
      const big = `User-agent: *\n${"Disallow: /a\n".repeat(400_000)}`;
      const cut = `User-agent: *\n${"Disallow: /a\n".repeat(40_000)}`; // about what is read of it
      expectNoBlowUp(
        () => rules(big).isDisallowed("/b"),
        () => rules(cut).isDisallowed("/b"),
      );
    });

    it("a line of 2000 characters or more is skipped, and the others are read", () => {
      const long = "a".repeat(5000);
      const robots = rules(`User-agent: *
Disallow: /x
Disallow: /${long}`);
      expect(robots.isDisallowed("/x")).toBe(true);
      expect(robots.isDisallowed(`/${long}`)).toBe(false);
    });
  });
});
