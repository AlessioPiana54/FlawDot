import { describe, expect, it } from "vitest";
import { cleanText, flattenText, formatNumbers, quoteText, selectorTail } from "../src/index.js";

describe("flattenText", () => {
  it("makes one line: control and invisible characters and runs of blanks become one space", () => {
    expect(flattenText("a\nb\r\n\tc​d‮e  f")).toBe("a b c d e f");
  });

  it("trims the ends and leaves a clean line as it is", () => {
    expect(flattenText("  x ")).toBe("x");
    expect(flattenText("plain text")).toBe("plain text");
  });

  it("treats the line and paragraph separators as blanks", () => {
    expect(flattenText("a b c")).toBe("a b c");
  });
});

describe("cleanText", () => {
  it("cuts at the limit by characters and marks the cut", () => {
    expect(cleanText("abcdefghij", 5)).toBe("abcd…");
    expect(cleanText("abcde", 5)).toBe("abcde");
  });

  it("never cuts in the middle of a pair of surrogates", () => {
    const text = "😀".repeat(10);
    expect(cleanText(text, 4)).toBe("😀😀😀…");
  });

  it("works on a very long text without reading all of it", () => {
    const huge = `${"x".repeat(1_000_000)}`;
    expect(cleanText(huge, 10)).toBe("xxxxxxxxx…");
  });
});

describe("quoteText", () => {
  it("is one line between quotes with the quote and the backslash escaped", () => {
    expect(quoteText('a "b"\n\\c', 20)).toBe('"a \\"b\\" \\\\c"');
  });
});

describe("formatNumbers", () => {
  it("writes a run of three or more as a range and a shorter one as a list", () => {
    expect(formatNumbers([1, 2, 3, 4, 5, 6, 7, 8, 10])).toBe("1-8, 10");
    expect(formatNumbers([4, 5])).toBe("4, 5");
    expect(formatNumbers([9, 3, 3, 1])).toBe("1, 3, 9");
    expect(formatNumbers([])).toBe("");
  });
});

describe("selectorTail", () => {
  it("is the whole selector when it fits", () => {
    expect(selectorTail("main > form > button", 80)).toBe("main > form > button");
  });

  it("keeps the last whole segments and marks that the start was cut", () => {
    expect(selectorTail("html > body > main > section.hero > a.cta", 20)).toBe(
      "… > section.hero > a.cta",
    );
  });

  it("marks a cut selector even when what is left is short", () => {
    expect(selectorTail(`x${" ".repeat(200)}y`, 10)).toBe("… > y");
  });

  it("cuts the start of a segment that is too long alone", () => {
    expect(selectorTail(`a > ${"x".repeat(50)}`, 10)).toBe(`…${"x".repeat(9)}`);
  });

  it("is one line, whatever the page put in it", () => {
    expect(selectorTail("a\n> b", 80)).not.toContain("\n");
  });
});
