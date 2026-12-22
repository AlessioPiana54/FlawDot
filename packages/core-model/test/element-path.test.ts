import { describe, expect, it } from "vitest";
import {
  SELECTOR_FRAME_SEPARATOR,
  SELECTOR_PATH_STEPS_MAX,
  SELECTOR_SHADOW_SEPARATOR,
  formatSelectorPath,
  mapSelectorPath,
  parseSelectorPath,
} from "../src/element-path.js";

describe("the separators", () => {
  it("are the ones of the contract, with a space on each side", () => {
    expect(SELECTOR_SHADOW_SEPARATOR).toBe(" >>> ");
    expect(SELECTOR_FRAME_SEPARATOR).toBe(" |> ");
    expect(SELECTOR_PATH_STEPS_MAX).toBe(10);
  });
});

describe("parseSelectorPath: a selector written as a path", () => {
  it.each([
    ["a plain selector", "main > button.cta", ["main > button.cta"]],
    ["a host and an element inside its shadow root", "#host >>> #b", [["#host", "#b"]]],
    ["two shadow roots, one in the other", "#a >>> #b >>> #c", [["#a", "#b", "#c"]]],
    ["an iframe and an element in it", "iframe |> #field", ["iframe", "#field"]],
    [
      "a shadow root in an iframe, and an iframe after it",
      "iframe |> #h >>> #x |> #y",
      ["iframe", ["#h", "#x"], "#y"],
    ],
    ["a selector with combinators of its own", "x-card > p >>> a ~ b", [["x-card > p", "a ~ b"]]],
  ])("reads %s", (_name, text, expected) => {
    expect(parseSelectorPath(text)).toEqual(expected);
  });

  it.each([
    ["inside an attribute value", '[data-x=" >>> "]', 0],
    ["inside an attribute in a path", 'a[title="x >>> y"] >>> b', 1],
    ["inside single quotes", "a[title=' |> '] >>> b", 1],
    ["inside a pseudo-class", ":is(a >>> b)", 0],
    ["inside brackets", "a[x >>> y]", 0],
    ["after a backslash", "a\\ >>> b", 0],
    ["inside a quote that holds a bracket", 'a[title="]"] >>> b', 1],
    ["inside a quote that holds a parenthesis", ':is([title=")"]) >>> b', 1],
  ])("does not cut %s", (_name, text, cuts) => {
    const path = parseSelectorPath(text);
    expect(path).toEqual(cuts === 0 ? [text] : [expect.any(Array)]);
    if (cuts === 1) expect((path[0] as readonly string[]).length).toBe(2);
  });

  it.each([
    ["an empty piece at the end", "a >>> "],
    ["an empty piece at the start", " >>> a"],
    ["an empty piece in the middle", "a >>>  >>> b"],
    ["a piece of spaces", "a >>>   >>> b"],
    ["a separator with no spaces", "a>>>b"],
    ["a separator with a space on one side only", "a >>>b"],
    ["an empty frame piece", "a |>  |> b"],
    ["a quote that is never closed", 'a[title="x >>> b'],
    ["a bracket that is never closed", "a[x >>> b"],
    ["a parenthesis that is never closed", ":is(a >>> b"],
    ["a parenthesis closed before it opens", "a) >>> b"],
    ["a closer that a later opener balances", "a) >>> b("],
    ["an empty selector", ""],
  ])("reads %s as a plain selector, and never throws", (_name, text) => {
    expect(parseSelectorPath(text)).toEqual([text]);
  });

  it("accepts ten pieces in a list and ten documents, and not eleven", () => {
    const list = (count: number): string =>
      Array.from({ length: count }, (_, index) => `s${String(index)}`).join(" >>> ");
    expect(parseSelectorPath(list(10))).toEqual([
      Array.from({ length: 10 }, (_, i) => `s${String(i)}`),
    ]);
    expect(parseSelectorPath(list(11))).toEqual([list(11)]);
    const frames = (count: number): string =>
      Array.from({ length: count }, (_, index) => `f${String(index)}`).join(" |> ");
    expect(parseSelectorPath(frames(10))).toHaveLength(10);
    expect(parseSelectorPath(frames(11))).toEqual([frames(11)]);
  });

  it("reads a very long hostile text in time that grows with its length", () => {
    const time = (text: string): number => {
      const started = Date.now();
      parseSelectorPath(text);
      return Date.now() - started;
    };
    parseSelectorPath("a >>> b");
    const small = Math.max(time("[".repeat(20_000)), 1);
    const big = time("[".repeat(2_000_000));
    // 100 times the input: a linear scan stays far from the 10 000 times of a quadratic one.
    expect(big).toBeLessThan(small * 2_000);
    expect(parseSelectorPath("(".repeat(50_000))).toEqual(["(".repeat(50_000)]);
  });
});

describe("formatSelectorPath: a path written as a selector", () => {
  it.each([
    [["main > button.cta"], "main > button.cta"],
    [[["#host", "#b"]], "#host >>> #b"],
    [[["#a", "#b", "#c"]], "#a >>> #b >>> #c"],
    [["iframe", "#field"], "iframe |> #field"],
    [["iframe", ["#h", "#x"], "#y"], "iframe |> #h >>> #x |> #y"],
    [[["#alone"]], "#alone"],
  ] as const)("writes %j as %s", (path, text) => {
    expect(formatSelectorPath(path)).toBe(text);
  });

  it("gives back the text it was made from, for every text that reads as a path", () => {
    for (const text of [
      "main > button.cta",
      "#host >>> #b",
      "#a >>> #b >>> #c",
      "iframe |> #field",
      "iframe |> #h >>> #x |> #y",
      'a[title="x >>> y"] >>> b',
      "a>>>b",
      "a >>> ",
      "",
    ]) {
      expect(formatSelectorPath(parseSelectorPath(text))).toBe(text);
    }
  });

  it("gives back the path it was made from, for every canonical path", () => {
    for (const path of [["a"], [["a", "b"]], ["f", "a"], ["f", ["a", "b"], "c"]] as const) {
      expect(parseSelectorPath(formatSelectorPath(path))).toEqual(path);
    }
  });
});

describe("mapSelectorPath: a function applied to every piece", () => {
  const shout = (piece: string): string => piece.toUpperCase();

  it("gives exactly the result of the function for a plain selector", () => {
    expect(mapSelectorPath("main > button", shout)).toBe("MAIN > BUTTON");
    expect(mapSelectorPath("a>>>b", shout)).toBe("A>>>B");
    expect(mapSelectorPath("", shout)).toBe("");
  });

  it("applies it to each piece and joins them with the canonical separators", () => {
    expect(mapSelectorPath("a >>> b", shout)).toBe("A >>> B");
    expect(mapSelectorPath("f |> a >>> b |> c", shout)).toBe("F |> A >>> B |> C");
  });

  it("keeps the separator of a piece that the function leaves empty", () => {
    expect(mapSelectorPath("a >>> b", (piece) => (piece === "a" ? "" : piece))).toBe(" >>> b");
  });
});

describe("mapSelectorPath: the role of each piece", () => {
  const roles: string[] = [];
  const spy = (piece: string, role?: string): string => {
    roles.push(`${piece}:${role ?? "-"}`);
    return piece;
  };
  const run = (text: string): string[] => {
    roles.length = 0;
    mapSelectorPath(text, spy);
    return [...roles];
  };

  it("gives no role to a plain selector, as before", () => {
    expect(run("main > button")).toEqual(["main > button:-"]);
  });

  it("calls every piece of a path in a shadow root the element, as there is no iframe", () => {
    expect(run("#h >>> #b")).toEqual(["#h:element", "#b:element"]);
  });

  it("calls the pieces that lead to the last document frame, and the last ones element", () => {
    expect(run("#f |> #x")).toEqual(["#f:frame", "#x:element"]);
    expect(run("#f |> #h >>> #x")).toEqual(["#f:frame", "#h:element", "#x:element"]);
    expect(run("#h >>> #f |> #x")).toEqual(["#h:frame", "#f:frame", "#x:element"]);
    expect(run("#a |> #b |> #c")).toEqual(["#a:frame", "#b:frame", "#c:element"]);
  });
});
