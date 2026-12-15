import { describe, expect, it, vi } from "vitest";
import { decodeEntities, scanTags } from "../src/markup.js";
import { expectNoBlowUp } from "./support/budget.js";

// Tests that read inputs of megabytes, or start servers, are given more than the default 5 s: a runner that is
// busy with other work (the browser tests) can take several times longer, and slow is not what they check.
vi.setConfig({ testTimeout: 30_000 });

const tags = (html: string) =>
  [...scanTags(html)].map((tag) => `${tag.closing ? "/" : ""}${tag.name}`);

describe("scanTags", () => {
  it("gives the tags in order, closing ones marked, names in lower case", () => {
    expect(tags("<DIV><p>text</p></Div>")).toEqual(["div", "p", "/p", "/div"]);
  });

  it("reads quoted, single-quoted and unquoted attributes, and a bare one", () => {
    const [tag] = [...scanTags(`<a href="/x?a=1&amp;b=2" id='k' class=plain download>`)];
    expect(tag?.attr("href")).toBe("/x?a=1&b=2");
    expect(tag?.attr("id")).toBe("k");
    expect(tag?.attr("class")).toBe("plain");
    expect(tag?.attr("download")).toBe("");
    expect(tag?.attr("missing")).toBeUndefined();
  });

  it("takes attribute names in any case, and the first one when a name is repeated", () => {
    const [tag] = [...scanTags(`<a HREF="/first" href="/second">`)];
    expect(tag?.attr("href")).toBe("/first");
  });

  it("keeps a > inside a quoted value", () => {
    const [tag] = [...scanTags(`<a title="a > b" href="/x">`)];
    expect(tag?.attr("href")).toBe("/x");
  });

  it("skips comments, doctype and processing instructions", () => {
    expect(tags(`<!DOCTYPE html><!-- <a href="/no"> --><?xml version="1.0"?><b>`)).toEqual(["b"]);
  });

  it("skips what is inside script, style, textarea and title", () => {
    const html = `<script>var s = "<a href='/no'>";</script><style>a{}</style><title><a></title><textarea><a></textarea><i>`;
    expect(tags(html)).toEqual([
      "script",
      "/script",
      "style",
      "/style",
      "title",
      "/title",
      "textarea",
      "/textarea",
      "i",
    ]);
  });

  it("finds the end of a script whatever the case of its closing tag", () => {
    expect(tags(`<script>x</SCRIPT><b>`)).toEqual(["script", "/script", "b"]);
  });

  it("stops at an unterminated comment or script instead of reading the rest as markup", () => {
    expect(tags(`<b><!-- never closed <a href="/no">`)).toEqual(["b"]);
    expect(tags(`<b><script> never closed <a href="/no">`)).toEqual(["b", "script"]);
  });

  it("treats a < that does not start a tag as text", () => {
    expect(tags(`1 < 2 and <b>3</b> <3 <`)).toEqual(["b", "/b"]);
  });

  it("treats a tag that never ends as text and goes on after its <", () => {
    expect(tags(`<a href="/x <b>`)).toEqual(["b"]);
  });

  it("gives up on a tag longer than 16 KB", () => {
    const long = `<a title="${"x".repeat(20_000)}" href="/x">`;
    expect(tags(long + "<b>")).toEqual(["b"]);
  });

  it("is lazy: it can be stopped after the first tag", () => {
    const iterator = scanTags("<a><b><c>")[Symbol.iterator]();
    expect(iterator.next().value?.name).toBe("a");
  });

  it("reads a large page that is normal whole: the budget of work is for hostile input only", () => {
    const row =
      '<div class="row"><a href="/p">some text of a normal length for a row</a> and more text, <b>bold</b></div>\n';
    const html = row.repeat(40_000); // about 4 MB
    expect([...scanTags(html)]).toHaveLength(40_000 * 6);
  });

  describe("on hostile input it stays linear and gives a partial result", () => {
    const MB = 1024 * 1024;
    const normal = (): unknown => [...scanTags("<p>some text of a page</p>\n".repeat(MB / 28))];
    const noBlowUp = (html: string): void => {
      expectNoBlowUp(() => [...scanTags(html)], normal);
    };

    it("1 MB of unterminated <a", () => {
      noBlowUp("<a ".repeat(MB / 3));
    });
    it("1 MB of unterminated quotes", () => {
      noBlowUp('<a href="'.repeat(MB / 9));
    });
    it("1 MB of <", () => {
      noBlowUp("<".repeat(MB));
    });
    it("1 MB of unterminated comments", () => {
      noBlowUp("<!--".repeat(MB / 4));
    });
    it("200 thousand nested divs", () => {
      noBlowUp("<div>".repeat(200_000));
    });
    it("a tag with 250 thousand attributes", () => {
      noBlowUp(`<a ${"a=1 ".repeat(250_000)}>`);
    });
    it("1 MB of entity runs", () => {
      noBlowUp(`<a href="${"&#&#".repeat(MB / 4)}">`);
    });
  });
});

describe("decodeEntities", () => {
  it.each([
    ["a &amp; b", "a & b"],
    ["&lt;&gt;&quot;&apos;", `<>"'`],
    ["&#65;&#x42;", "AB"],
    ["&AMP;", "&"],
    ["&unknown; &#; &#xZZ; &amp", "&unknown; &#; &#xZZ; &amp"],
    ["&amp;amp;", "&amp;"],
  ])("%s", (input, output) => {
    expect(decodeEntities(input)).toBe(output);
  });

  it("does not expand a name that a DOCTYPE could define (no entity is ever defined)", () => {
    expect(decodeEntities("&lol9;")).toBe("&lol9;");
  });

  it("leaves a number that is not a character as it is", () => {
    expect(decodeEntities("&#1114112;")).toBe("&#1114112;");
    expect(decodeEntities("&#0;")).toBe("&#0;");
  });
});
