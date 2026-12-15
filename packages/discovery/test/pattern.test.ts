import { describe, expect, it } from "vitest";
import { templatePatterns } from "../src/pattern.js";

const O = "https://example.com";
const patternsOf = (...paths: string[]): string[] => {
  const urls = paths.map((path) => O + path);
  const map = templatePatterns(urls);
  return urls.map((url) => map.get(url) ?? "MISSING");
};

describe("templatePatterns", () => {
  it("gives the root as /", () => {
    expect(patternsOf("/")).toEqual(["/"]);
  });

  describe("ids", () => {
    it.each([
      ["/products/12", "/products/:id"],
      ["/products/0042", "/products/:id"],
      ["/team/3f2504e0-4f89-41d3-9a0c-0305e82c3301", "/team/:id"],
      ["/team/3F2504E0-4F89-41D3-9A0C-0305E82C3301", "/team/:id"],
      ["/orders/507f1f77bcf86cd799439011", "/orders/:id"],
      ["/orders/01ARZ3NDEKTSV4RRFFQ69G5FAV", "/orders/:id"],
    ])("%s -> %s", (path, expected) => {
      expect(patternsOf(path)).toEqual([expected]);
    });

    it("does not take a word, or a long word, for an id", () => {
      expect(patternsOf("/about", "/abcdefabcdefabcdefabcdef", "/2024-report")).toEqual([
        "/about",
        "/abcdefabcdefabcdefabcdef",
        "/2024-report",
      ]);
    });

    it("keeps an id as an id when it is the only kind of child", () => {
      expect(patternsOf("/products/1", "/products/2", "/products/3")).toEqual([
        "/products/:id",
        "/products/:id",
        "/products/:id",
      ]);
    });
  });

  describe("slugs", () => {
    it("takes the children of a prefix that has more than one for a slug", () => {
      expect(patternsOf("/blog/a", "/blog/b")).toEqual(["/blog/:slug", "/blog/:slug"]);
    });

    it("leaves a single child as it is", () => {
      expect(patternsOf("/docs/intro")).toEqual(["/docs/intro"]);
    });

    it("does not touch the pages of the root: /about and /contact are two templates", () => {
      expect(patternsOf("/about", "/contact", "/pricing")).toEqual([
        "/about",
        "/contact",
        "/pricing",
      ]);
    });

    it("keeps the index of the prefix apart from its children", () => {
      expect(patternsOf("/blog", "/blog/a", "/blog/b")).toEqual([
        "/blog",
        "/blog/:slug",
        "/blog/:slug",
      ]);
    });

    it("merges the subtrees of the slugs", () => {
      expect(patternsOf("/blog/a/comments", "/blog/b/comments", "/blog/a")).toEqual([
        "/blog/:slug/comments",
        "/blog/:slug/comments",
        "/blog/:slug",
      ]);
    });

    it("takes a mix of ids and words for a slug", () => {
      expect(patternsOf("/p/12", "/p/new")).toEqual(["/p/:slug", "/p/:slug"]);
    });

    it("treats a language as part of the root", () => {
      expect(patternsOf("/en/about", "/en/pricing", "/it/about", "/it/pricing")).toEqual([
        "/en/about",
        "/en/pricing",
        "/it/about",
        "/it/pricing",
      ]);
      expect(patternsOf("/en/blog/a", "/en/blog/b")).toEqual(["/en/blog/:slug", "/en/blog/:slug"]);
      expect(patternsOf("/pt-br/x", "/pt-br/y")).toEqual(["/pt-br/x", "/pt-br/y"]);
    });

    it("decides each prefix on its own", () => {
      expect(patternsOf("/blog/a", "/blog/b", "/docs/intro", "/shop/12/reviews")).toEqual([
        "/blog/:slug",
        "/blog/:slug",
        "/docs/intro",
        "/shop/:id/reviews",
      ]);
    });
  });

  describe("the query", () => {
    it("is in the template by the names of its parameters, not their values", () => {
      expect(patternsOf("/search?q=a&page=2", "/search?page=3&q=b", "/search")).toEqual([
        "/search?page&q",
        "/search?page&q",
        "/search",
      ]);
    });
  });

  it("gives the same templates whatever the order of the addresses", () => {
    const paths = [
      "/blog/a",
      "/blog/b",
      "/products/1",
      "/products/2",
      "/about",
      "/blog",
      "/blog/a/x",
    ];
    const forward = patternsOf(...paths);
    const backward = patternsOf(...[...paths].reverse()).reverse();
    expect(backward).toEqual(forward);
  });

  it("gives one entry for each address, and none for an address that is not one", () => {
    const map = templatePatterns([`${O}/a`, `${O}/a`, "not a url"]);
    expect([...map.keys()]).toEqual([`${O}/a`]);
  });
});

describe("templatePatterns: the languages that the pages declare", () => {
  const withLanguages = (languages: string[], ...paths: string[]): string[] => {
    const urls = paths.map((path) => O + path);
    const map = templatePatterns(urls, new Set(languages));
    return urls.map((url) => map.get(url) ?? "MISSING");
  };

  it("keeps the pages of a declared language apart, as the pages of the root", () => {
    expect(
      withLanguages(["en", "it"], "/en/about", "/en/pricing", "/it/about", "/it/pricing"),
    ).toEqual(["/en/about", "/en/pricing", "/it/about", "/it/pricing"]);
  });

  it("reads a folder of two letters that is not a declared language as a section", () => {
    expect(withLanguages(["en", "it"], "/ai/about", "/ai/pricing")).toEqual([
      "/ai/:slug",
      "/ai/:slug",
    ]);
    expect(patternsOf("/ai/about", "/ai/pricing")).toEqual(["/ai/about", "/ai/pricing"]);
  });

  it("takes a code with a region as the whole and as its language", () => {
    expect(withLanguages(["pt-br"], "/pt-br/x", "/pt-br/y")).toEqual(["/pt-br/x", "/pt-br/y"]);
    expect(withLanguages(["pt-br"], "/pt/x", "/pt/y")).toEqual(["/pt/x", "/pt/y"]);
    expect(withLanguages(["en-us"], "/en/a", "/en/b")).toEqual(["/en/a", "/en/b"]);
    expect(withLanguages(["en"], "/en-us/a", "/en-us/b")).toEqual(["/en-us/:slug", "/en-us/:slug"]);
  });

  it("does not tell a language apart by its case", () => {
    expect(withLanguages(["en"], "/EN/a", "/EN/b")).toEqual(["/EN/a", "/EN/b"]);
  });

  it("is the rule of two letters when no language is known", () => {
    expect(withLanguages([], "/ai/about", "/ai/pricing")).toEqual(
      patternsOf("/ai/about", "/ai/pricing"),
    );
  });

  it("does not depend on the order of the addresses", () => {
    const paths = ["/en/a", "/en/b", "/ai/a", "/ai/b", "/ai/c"];
    const forward = withLanguages(["en"], ...paths);
    const backward = withLanguages(["en"], ...[...paths].reverse()).reverse();
    expect(backward).toEqual(forward);
  });
});
