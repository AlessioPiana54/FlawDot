/// <reference lib="dom" />
import { beforeAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import {
  SELECTOR_SHADOW_SEPARATOR,
  type Box,
  type Capture,
  type ElementPath,
} from "@flawdot/core-model";
import { collectCandidates } from "../src/in-page/collect.js";
import { RAW_MAX } from "../src/raw.js";
import { context, idleSignal, target } from "./support/fakes.js";
import { desktop, expectBox, useCaptureKit } from "./support/capture-kit.js";

// Elements in the open shadow roots of a page are numbered too. The page of this file is captured once, and every
// test reads what that one visit found. Every box in the page is written in pixels.
const kit = useCaptureKit();

interface Visit {
  capture: Capture;
  raw: { selector: string; domIndex: number }[];
  boxes: Record<string, Box | null>;
}

let visit: Visit;

const BOXES: Record<string, string | ElementPath> = {
  "string, shadow root": "#card >>> button.go",
  "path, shadow root": [["#card", "button.go"]],
  "string, two shadow roots": "#card >>> #inner >>> a:nth-of-type(1)",
  "string, plain selector": "#after",
  "string, nothing there": "#card >>> #nope",
  "string, closed shadow root": "#closed >>> #cb",
  "string, malformed path": "#card >>>",
};

beforeAll(async () => {
  let taken: Visit["raw"] = [];
  const boxes: Visit["boxes"] = {};
  const capture = await kit
    .urlCapture()
    .capture(
      target(`${kit.server.origin}/shadow.html`),
      desktop,
      context(),
      idleSignal,
      async (live) => {
        const collected = await (live.page as Page).evaluate(collectCandidates, {
          max: RAW_MAX,
          selectorMax: 2000,
        });
        taken = collected.elements.map(({ selector, domIndex }) => ({ selector, domIndex }));
        for (const [name, path] of Object.entries(BOXES)) boxes[name] = await live.boxOf(path);
      },
    );
  visit = { capture, raw: taken, boxes };
}, 90_000);

const selectors = (): string[] => visit.capture.elements.map((element) => element.selector);
const find = (selector: string) =>
  visit.capture.elements.find((element) => element.selector === selector);
const chain = (level: number): string =>
  Array.from({ length: level }, (_, index) => `#d${String(index + 1)}`)
    .concat(`#b${String(level)}`)
    .join(SELECTOR_SHADOW_SEPARATOR);

describe("the elements in an open shadow root", () => {
  it("are numbered, with the selector of the host, the separator and the selector inside", () => {
    expect(selectors()).toEqual(
      expect.arrayContaining([
        "#card >>> button.go",
        "#card >>> p:nth-of-type(1)",
        "#card >>> #inner >>> a:nth-of-type(1)",
      ]),
    );
  });

  it("are numbered besides the host and the elements of the page, each with its own box and number", () => {
    const go = find("#card >>> button.go");
    expect(go).toBeDefined();
    expectBox(go!.box, { x: 30, y: 25, width: 80, height: 30 });
    expect(find("#after")?.tag).toBe("p");
    expect(new Set(visit.capture.elements.map((element) => element.mark)).size).toBe(
      visit.capture.elements.length,
    );
  });

  it("have a selector that is only one in their own root: the same id in two shadow roots and the page", () => {
    expect(selectors()).toEqual(expect.arrayContaining(["#ok", "#i1 >>> #ok", "#i2 >>> #ok"]));
  });

  it("tell two children of a shadow root that have nothing of their own apart by their position", () => {
    expect(selectors()).toEqual(
      expect.arrayContaining(["#two >>> button:nth-of-type(1)", "#two >>> button:nth-of-type(2)"]),
    );
  });

  it("keep their number when the path by position of one also fits another one lower in the same shadow root", () => {
    const nested = selectors().filter((selector) => selector.startsWith("#nest >>> "));
    expect(nested).toHaveLength(2);
    expect(new Set(nested).size).toBe(2);
    // The path of the first button starts at the top of the shadow root: the way up stops there, so it is anchored.
    expect(nested.some((selector) => selector.includes(":not(* > *)"))).toBe(true);
  });

  it("are read down to five shadow roots, one in the other, and no further", () => {
    for (const level of [1, 2, 3, 4, 5]) expect(selectors()).toContain(chain(level));
    expect(selectors().some((selector) => selector.endsWith("#b6"))).toBe(false);
  });

  it("are not read in a closed shadow root", () => {
    expect(selectors().some((selector) => selector.includes("#cb"))).toBe(false);
  });

  it("have no circle of their own when they are part of a link that their host is in", () => {
    expect(selectors()).toContain("#wrap");
    expect(selectors().some((selector) => selector.includes("#shot"))).toBe(false);
  });

  it("are named from the ids of their own shadow root, not from the ones of the page", () => {
    expect(find("#form >>> #field")?.name).toBe("Shadow label");
  });

  it("come after their host and before what follows it, in the order of the document", () => {
    const index = (selector: string): number => {
      const found = visit.raw.find((element) => element.selector === selector);
      if (found === undefined) throw new Error(`no ${selector}`);
      return found.domIndex;
    };
    expect(index("#card >>> button.go")).toBeLessThan(index("#card >>> p:nth-of-type(1)"));
    expect(index("#card >>> p:nth-of-type(1)")).toBeLessThan(
      index("#card >>> #inner >>> a:nth-of-type(1)"),
    );
    expect(index("#card >>> #inner >>> a:nth-of-type(1)")).toBeLessThan(index("#i1 >>> #ok"));
    expect(index("#i1 >>> #ok")).toBeLessThan(index("#i2 >>> #ok"));
    expect(index("#i2 >>> #ok")).toBeLessThan(index("#ok"));
    expect(index("#ok")).toBeLessThan(index("#after"));
    const indices = visit.raw.map((element) => element.domIndex);
    expect(new Set(indices).size).toBe(indices.length);
  });
});

describe("the box of an element that is written as a path", () => {
  it("is the same for the text and for the path, and is the box that the capture numbered", () => {
    const numbered = find("#card >>> button.go")!.box;
    expectBox(visit.boxes["string, shadow root"] as Box, numbered);
    expectBox(visit.boxes["path, shadow root"] as Box, numbered);
    const deep = find("#card >>> #inner >>> a:nth-of-type(1)")!.box;
    expectBox(visit.boxes["string, two shadow roots"] as Box, deep);
  });

  it("is that of a plain selector, as before, when the text has no separator", () => {
    expectBox(visit.boxes["string, plain selector"] as Box, find("#after")!.box);
  });

  it("is nothing when nothing is there, when the shadow root is closed or when the text is not a path", () => {
    expect(visit.boxes["string, nothing there"]).toBeNull();
    expect(visit.boxes["string, closed shadow root"]).toBeNull();
    expect(visit.boxes["string, malformed path"]).toBeNull();
  });
});

describe("a page that works against the script, and a page that is too big", () => {
  it("still has its shadow roots read when the page replaces shadowRoot and querySelector", async () => {
    const { elements } = await kit.take("/path-hostile.html");
    expect(elements.map((element) => element.selector)).toContain("#host >>> #sb");
  });

  it("counts the elements of the shadow roots in the cap on the number of elements", async () => {
    const capped = await kit.take("/shadow.html", { maxElements: 5 });
    expect(capped.elements).toHaveLength(5);
    expect(capped.truncation?.elements?.kept).toBe(5);
    expect(capped.truncation?.elements?.found).toBe(visit.capture.elements.length);
  });

  it("stops looking at a page that has more elements than the scan allows, and says so", async () => {
    const { result } = await kit.takeAndInspect("/shadow.html", async (page) => {
      await page.evaluate(() => {
        const filler = document.createElement("div");
        filler.innerHTML = "<i></i>".repeat(51_000);
        document.body.append(filler);
      });
      const found = await page.evaluate(collectCandidates, { max: 1_000_000, selectorMax: 2000 });
      return found.reachedMax;
    });
    expect(result).toBe(true);
  });
});
