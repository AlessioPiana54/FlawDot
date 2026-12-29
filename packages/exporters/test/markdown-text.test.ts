import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import { codeSpan, esc, fence } from "../src/markdown-text.js";

const parser = new MarkdownIt({ html: false, linkify: true });

/** The kinds of node that a piece of Markdown makes, so a test can see that a page did not add one. */
const kinds = (markdown: string): string[] => {
  const found = new Set<string>();
  const walk = (tokens: ReturnType<typeof parser.parse>): void => {
    for (const token of tokens) {
      found.add(token.type);
      if (token.children !== null) walk(token.children);
    }
  };
  walk(parser.parse(markdown, {}));
  return [...found].sort();
};

const hostile = [
  "**bold** and _italic_ and ~~gone~~",
  "[click](javascript:alert(1)) and ![img](http://evil.example/p.png?q=secret)",
  "<script>alert(1)</script> <img src=x onerror=alert(2)> <!-- comment -->",
  "&amp; &lt;b&gt; &#60;",
  "https://evil.example/path?x=1 www.evil.example a@b.example mailto:a@b.example",
  "line one\n# Heading\n- item\n1. item\n> quote\n---\n===\n| a | b |",
  '[ref]: http://evil.example/ "title"',
  "`one` ``two`` ```three``` `````five`````",
  "bidi ‮ and zero ​ and sep   and nul \u0000 done",
];

describe("esc: page text inside a sentence", () => {
  it("makes a paragraph and nothing else, whatever the page wrote", () => {
    for (const text of hostile) {
      const markdown = `Text: ${esc(text, 2000)}`;
      const allowed = new Set([
        "inline",
        "paragraph_close",
        "paragraph_open",
        "text",
        "code_inline",
        "softbreak",
        "text_special",
        "escape",
      ]);
      for (const kind of kinds(markdown))
        expect(allowed.has(kind), `${text} -> ${kind}`).toBe(true);
    }
  });

  it("writes no link and no image, no heading and no list, and no raw tag", () => {
    for (const text of hostile) {
      const markdown = `Text: ${esc(text, 2000)}`;
      expect(markdown).not.toMatch(/\n/);
      expect(parser.render(markdown)).not.toMatch(
        /<(a|img|script|h\d|ul|ol|li|blockquote|table|hr)[\s>/]/,
      );
    }
  });

  it("keeps the words of the text", () => {
    expect(parser.renderInline(esc("Image has no text alternative", 100))).toBe(
      "Image has no text alternative",
    );
    expect(parser.renderInline(esc("a < b & c > d", 100))).toBe("a &lt; b &amp; c &gt; d");
  });

  it("puts an address, a www name and an e-mail in a code span, so that they are not links", () => {
    const html = parser.renderInline(
      esc("see https://x.example/a and www.x.example and a@b.example", 200),
    );
    expect(html).not.toContain("<a ");
    expect(html).toContain("<code>https://x.example/a</code>");
  });

  it("is one line and cut at the limit", () => {
    const text = esc("a\nb\r\nc ".repeat(1000), 50);
    expect(text).not.toMatch(/[\r\n]/);
    expect(Array.from(text).length).toBeLessThanOrEqual(60);
  });

  it("cuts a very long text without reading all of it", () => {
    expect(esc("x".repeat(5_000_000), 20)).toBe(`${"x".repeat(19)}…`);
  });
});

describe("codeSpan: page text between backticks", () => {
  it("is one code span, even when the text has backticks of its own", () => {
    for (const text of [
      "a`b",
      "``",
      "`start",
      "end`",
      "```x```",
      "`".repeat(100),
      " spaced ",
      "plain",
    ]) {
      const html = parser.renderInline(codeSpan(text, 500));
      expect(html.startsWith("<code>")).toBe(true);
      expect(html.endsWith("</code>")).toBe(true);
      expect(html.split("<code>")).toHaveLength(2);
    }
  });

  it("shows the text as it is", () => {
    expect(parser.renderInline(codeSpan("a`b", 50))).toBe("<code>a`b</code>");
    expect(parser.renderInline(codeSpan('<b> & "q"', 50))).toBe(
      "<code>&lt;b&gt; &amp; &quot;q&quot;</code>",
    );
  });

  it("is empty for an empty text, since an empty code span is not one", () => {
    expect(codeSpan("   ", 10)).toBe("");
  });

  it("is one line and cut at the limit", () => {
    expect(codeSpan("a\nb", 10)).toBe("`a b`");
    expect(codeSpan("x".repeat(100), 10)).toBe(`\`${"x".repeat(9)}…\``);
  });
});

describe("fence: a block of text", () => {
  it("is one code block, whatever the text holds", () => {
    for (const body of ["plain", "```", "line\n```\nmore", "`".repeat(10), "~~~\n# h"]) {
      const tokens = parser.parse(fence(body), {});
      expect(tokens.map((token) => token.type)).toEqual(["fence"]);
      expect(tokens[0]?.content).toBe(`${body}\n`);
    }
  });

  it("gives the block the language of text", () => {
    expect(parser.parse(fence("x"), {})[0]?.info).toBe("text");
  });
});

describe("esc: the characters that make Markdown", () => {
  it("turns a tag into text with entities", () => {
    expect(esc("<b>x</b>", 50)).toBe("&lt;b&gt;x&lt;/b&gt;");
  });

  it("escapes a mark of heading, so a text that is moved to a line of its own stays text", () => {
    expect(esc("# title", 50)).toBe("\\# title");
  });

  it.each([
    "x.com/a",
    "www.evil.example",
    "a@evil.example",
    "mailto:a@b.co",
    "https://evil.example/a",
  ])("does not let %s become a link", (word) => {
    const parser = new MarkdownIt({ html: false, linkify: true });
    const types = parser.parse(esc(word, 100), {}).flatMap((token) => token.children ?? []);
    expect(types.map((token) => token.type)).not.toContain("link_open");
  });
});
