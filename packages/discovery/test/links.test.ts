import { describe, expect, it } from "vitest";
import { MAX_LINKS_PER_PAGE, extractLinks } from "../src/links.js";

const PAGE = "https://example.com/dir/page";

describe("extractLinks", () => {
  it("gives the address of each link, resolved against the page", () => {
    const html = `<a href="/a">1</a><a href="b">2</a><a href="https://other.test/c">3</a><a href="?q=1">4</a>`;
    expect(extractLinks(html, PAGE)).toEqual([
      "https://example.com/a",
      "https://example.com/dir/b",
      "https://other.test/c",
      "https://example.com/dir/page?q=1",
    ]);
  });

  it("reads the links of an area too, and not those of other tags", () => {
    const html = `<area href="/map"><link href="/css"><img src="/i.png"><form action="/post"><script src="/s.js"></script>`;
    expect(extractLinks(html, PAGE)).toEqual(["https://example.com/map"]);
  });

  it("uses the first <base href> for the links after it", () => {
    const html = `<base href="/base/"><a href="x">1</a><base href="/second/"><a href="y">2</a>`;
    expect(extractLinks(html, PAGE)).toEqual([
      "https://example.com/base/x",
      "https://example.com/base/y",
    ]);
  });

  it("ignores a <base> that is not an address", () => {
    expect(extractLinks(`<base href="http://"><a href="x">1</a>`, PAGE)).toEqual([
      "https://example.com/dir/x",
    ]);
  });

  it("leaves out an empty href, a lone fragment, a download and links that cannot be resolved", () => {
    const html = `<a href="">a</a><a href="#top">b</a><a href="/f.zip" download>c</a><a href="http://">d</a><a>e</a>`;
    expect(extractLinks(html, PAGE)).toEqual([]);
  });

  it("keeps a link to another scheme: it is for the caller to refuse", () => {
    expect(
      extractLinks(`<a href="mailto:a@b.c">m</a><a href="javascript:void(0)">j</a>`, PAGE),
    ).toEqual(["mailto:a@b.c", "javascript:void(0)"]);
  });

  it("decodes entities in the address", () => {
    expect(extractLinks(`<a href="/x?a=1&amp;b=2">x</a>`, PAGE)).toEqual([
      "https://example.com/x?a=1&b=2",
    ]);
  });

  it("does not read links inside comments, scripts and styles", () => {
    const html = `<!-- <a href="/c"> --><script>"<a href='/s'>"</script><style>/*<a href="/t">*/</style><a href="/ok">`;
    expect(extractLinks(html, PAGE)).toEqual(["https://example.com/ok"]);
  });

  it("gives at most the cap, from the top of the page", () => {
    const html = Array.from(
      { length: MAX_LINKS_PER_PAGE + 100 },
      (_, n) => `<a href="/p${String(n)}">`,
    ).join("");
    const links = extractLinks(html, PAGE);
    expect(links).toHaveLength(MAX_LINKS_PER_PAGE);
    expect(links[0]).toBe("https://example.com/p0");
  });

  it("keeps a link that appears twice twice: counting them is for the caller", () => {
    expect(extractLinks(`<a href="/a"><a href="/a">`, PAGE)).toHaveLength(2);
  });
});
