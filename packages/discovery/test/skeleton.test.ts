import { describe, expect, it, vi } from "vitest";
import { digestOf, SIMILAR_AT, similarity, skeletonKey } from "../src/skeleton.js";
import { expectNoBlowUp } from "./support/budget.js";

vi.setConfig({ testTimeout: 30_000 });

const edges = (html: string): string[] => [...digestOf(html).skeleton].sort();
const set = (...values: string[]): ReadonlySet<string> => new Set(values);

describe("digestOf: the skeleton", () => {
  it("is the set of the edges between the structural tags, with body as the root", () => {
    expect(
      edges(
        "<html><body><header><nav><a href='/'>x</a></nav></header><main><h1>t</h1></main><footer></footer></body></html>",
      ),
    ).toEqual(["body>footer", "body>header", "body>main", "header>nav", "main>h1"]);
  });

  it("leaves out the tags that depend on the content and not on the structure", () => {
    expect(
      edges("<body><div><div><p>a</p><span>b</span><a href='/'>c</a></div></div></body>"),
    ).toEqual([]);
  });

  it("puts a tag under its nearest structural ancestor, whatever is in between", () => {
    expect(
      edges("<main><div><div><section><div><h2>t</h2></div></section></div></div></main>"),
    ).toEqual(["body>main", "main>section", "section>hn"]);
  });

  it("gives a list of 3 items and a list of 18 the same skeleton", () => {
    const list = (count: number): string =>
      `<main><aside><ul>${"<li><a href='/'>x</a></li>".repeat(count)}</ul></aside></main>`;
    expect(digestOf(list(3)).skeleton).toEqual(digestOf(list(18)).skeleton);
    expect(edges(list(3))).toEqual(["aside>ul", "body>main", "main>aside", "ul>li"]);
  });

  it("reads the items of a list that are never closed", () => {
    expect(edges("<ul><li>a<li>b<li>c</ul><p>x</p>")).toEqual(["body>ul", "ul>li"]);
  });

  it("reads the cells of a table whose rows and cells are never closed", () => {
    expect(edges("<table><tr><td>a<td>b<tr><td>c</table><img src='x.png'>")).toEqual([
      "body>img",
      "body>table",
      "table>tr",
      "tr>td",
    ]);
  });

  it("does not count the headings below h1 apart: they are one kind", () => {
    expect(edges("<main><h2>a</h2><h3>b</h3><h6>c</h6></main>")).toEqual(["body>main", "main>hn"]);
    expect(edges("<main><h1>a</h1></main>")).toEqual(["body>main", "main>h1"]);
  });

  it("puts a form control under the form, and a void tag does not become the parent of what follows", () => {
    expect(
      edges(
        "<form><label>a<input name=a></label><select></select><button>go</button></form><h1>t</h1>",
      ),
    ).toEqual(["body>form", "body>h1", "form>button", "form>label", "form>select", "label>input"]);
  });

  it("ignores a closing tag that closes nothing, and closes what is inside an element that closes", () => {
    expect(edges("</section></main><nav><ul><li>a</nav><h1>t</h1>")).toEqual([
      "body>h1",
      "body>nav",
      "nav>ul",
      "ul>li",
    ]);
  });

  it("does not read what is in a script, a style or a comment", () => {
    expect(
      edges(
        "<script>var a='<main><form>'</script><style>main{}</style><!-- <aside> --><nav></nav>",
      ),
    ).toEqual(["body>nav"]);
  });

  it("gives the same skeleton in any case", () => {
    expect(edges("<MAIN><H1>t</H1></MAIN>")).toEqual(["body>main", "main>h1"]);
  });

  it("is empty for a page with no structure (the shell of a single-page app) and for text", () => {
    expect(
      digestOf("<html><body><div id=app></div><script src=/app.js></script></body></html>").skeleton
        .size,
    ).toBe(0);
    expect(digestOf("not a page").skeleton.size).toBe(0);
    expect(digestOf("").skeleton.size).toBe(0);
  });

  it("is made on the first 512 different edges at most", () => {
    const parents =
      "header nav main aside footer section article form fieldset ul ol dl table thead tbody figure details dialog".split(
        " ",
      );
    const children = [
      ...parents,
      "li",
      "tr",
      "td",
      "th",
      "h1",
      "h2",
      "img",
      "input",
      "select",
      "textarea",
      "button",
      "video",
      "iframe",
      "canvas",
    ];
    const every = parents
      .flatMap((parent) => children.map((child) => `<${parent}><${child}></${child}></${parent}>`))
      .join("");
    expect(parents.length * children.length).toBeGreaterThan(512);
    expect(digestOf(every).skeleton.size).toBe(512);
  });

  it("does not make a tag that is never closed the parent of what follows it", () => {
    expect(edges("<main><img src=a><input><h1>t</h1><button>go</main>")).toEqual([
      "body>main",
      "main>button",
      "main>h1",
      "main>img",
      "main>input",
    ]);
  });

  it("does not go deeper than 64 levels, and stays fast on a page made to be slow", () => {
    const normal = (size: number) => () => digestOf("<p>x</p>".repeat(Math.ceil(size / 8)));
    const deep = "<section>".repeat(100_000);
    expectNoBlowUp(() => digestOf(deep), normal(deep.length));
    expect(digestOf(deep).skeleton.size).toBeLessThanOrEqual(2);
    const unclosed = "<ul>".repeat(200_000);
    expectNoBlowUp(() => digestOf(unclosed), normal(unclosed.length));
    const items = "<li>".repeat(200_000);
    expectNoBlowUp(() => digestOf(items), normal(items.length));
    const buried = `${"<section>".repeat(40_000)}${"</aside>".repeat(40_000)}`;
    expectNoBlowUp(() => digestOf(buried), normal(buried.length));
    const stray = `<main>${"</section>".repeat(200_000)}`;
    expectNoBlowUp(() => digestOf(stray), normal(stray.length));
  });
});

describe("digestOf: the language of the page", () => {
  it("is the lang of the first <html>, in lower case with a hyphen", () => {
    expect(digestOf("<html lang='PT_br'><body></body></html>").lang).toBe("pt-br");
  });

  it("is null when the page does not say, or says something that is not a language", () => {
    expect(digestOf("<html><body></body></html>").lang).toBeNull();
    expect(digestOf("<html lang=''><body></body></html>").lang).toBeNull();
    expect(digestOf("<html lang='not a language'><body></body></html>").lang).toBeNull();
    expect(digestOf("<main></main>").lang).toBeNull();
  });

  it("does not take the hreflang of the alternates for the language of the page", () => {
    const page = `<html lang="en"><head><link rel="alternate" hreflang="fr" href="/fr/"></head><body></body></html>`;
    expect(digestOf(page).lang).toBe("en");
    const noLang = `<html><head><link rel="alternate" hreflang="fr" href="/fr/"></head><body></body></html>`;
    expect(digestOf(noLang).lang).toBeNull();
  });

  it("is the lang of the first <html> and not of one that comes after", () => {
    expect(digestOf("<html lang=en><html lang=fr>").lang).toBe("en");
  });

  it("is not read from a tag that is in the body", () => {
    expect(digestOf("<body><main></main><html lang=fr></body>").lang).toBeNull();
  });
});

describe("similarity", () => {
  it("is the share of the edges that the two have, of all the edges that either has", () => {
    expect(similarity(set("a", "b", "c", "d"), set("a", "b", "c", "e"))).toBeCloseTo(3 / 5, 9);
  });

  it("is 1 for the same skeleton and 0 for skeletons with nothing in common", () => {
    expect(similarity(set("a", "b"), set("b", "a"))).toBe(1);
    expect(similarity(set("a"), set("b"))).toBe(0);
  });

  it("is 1 for two pages with no structure (there is nothing to tell them apart by), and 0 when only one has none", () => {
    expect(similarity(set(), set())).toBe(1);
    expect(similarity(set(), set("a"))).toBe(0);
    expect(similarity(set("a"), set())).toBe(0);
  });

  it("joins two docs pages that differ by the number of items and splits a page that gains a table", () => {
    const base = digestOf(
      "<header><nav></nav></header><main><aside><ul><li>a</li></ul></aside><article><h1>t</h1></article></main><footer></footer>",
    ).skeleton;
    const longer = digestOf(
      `<header><nav></nav></header><main><aside><ul>${"<li>a</li>".repeat(18)}</ul></aside><article><h1>t</h1></article></main><footer></footer>`,
    ).skeleton;
    const withTable = digestOf(
      "<header><nav></nav></header><main><aside><ul><li>a</li></ul></aside><article><h1>t</h1><table><tr><td>x</td></tr></table></article></main><footer></footer>",
    ).skeleton;
    expect(similarity(base, longer)).toBe(1);
    expect(similarity(base, withTable)).toBeCloseTo(9 / 12, 9);
    expect(similarity(base, withTable)).toBeLessThan(SIMILAR_AT);
  });

  it("tells a team page from a careers page, which share most of the tag names", () => {
    const team = digestOf(
      "<header><nav></nav></header><main><section><ul><li><img src=a><h2>n</h2></li></ul></section></main><footer></footer>",
    ).skeleton;
    const careers = digestOf(
      "<header><nav></nav></header><main><form><label><input></label><select></select><button>go</button></form></main><footer></footer>",
    ).skeleton;
    expect(similarity(team, careers)).toBeLessThan(0.5);
  });

  it("joins at exactly the threshold", () => {
    expect(SIMILAR_AT).toBe(0.8);
    expect(similarity(set("a", "b", "c", "d"), set("a", "b", "c", "d", "e"))).toBeCloseTo(0.8, 9);
  });
});

describe("skeletonKey", () => {
  it("is the same for the same edges in any order, and short", () => {
    expect(skeletonKey(set("a>b", "c>d"))).toBe(skeletonKey(set("c>d", "a>b")));
    expect(skeletonKey(set("a>b", "c>d"))).toMatch(/^[0-9a-f]{8}$/);
  });

  it("is not the same for other edges", () => {
    expect(skeletonKey(set("a>b"))).not.toBe(skeletonKey(set("a>c")));
    expect(skeletonKey(set("a>b", "c>d"))).not.toBe(skeletonKey(set("a>bc>d")));
  });

  it("has a value for no edges", () => {
    expect(skeletonKey(set())).toMatch(/^[0-9a-f]{8}$/);
  });
});
