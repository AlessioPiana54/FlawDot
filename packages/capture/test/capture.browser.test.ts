import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SELECTOR_MAX, captureSchema } from "@flawdot/core-model";
import { FIXED_NOW } from "./support/fakes.js";
import { boxOf, desktop, expectBox, sharpDesktop, useCaptureKit } from "./support/capture-kit.js";

// Part of the tests that drive a real Chromium against the pages in test/fixtures/site (see support/capture-kit.ts).
// Every box in those pages is written in pixels, so what is expected does not depend on fonts or on the system.
const kit = useCaptureKit();
const { take, takeAndInspect } = kit;

describe("a capture of a page with a fixed header", () => {
  it("returns a capture that passes the schema, with its files and its title", async () => {
    const capture = await take("/landing.html");
    expect(captureSchema.safeParse(capture).success).toBe(true);
    expect(capture.title).toBe("Landing");
    expect(capture.capturedAt).toBe(FIXED_NOW.toISOString());
    expect(capture.viewport).toEqual(desktop);
    expect(capture.screenshot).toMatchObject({ width: 1440, height: 2400 });
    expect(existsSync(capture.screenshot.path)).toBe(true);
    expect(existsSync(capture.marked.path)).toBe(true);
    expect(capture.marked.path).not.toBe(capture.screenshot.path);
    // The marked picture is not a copy: it has the numbers on it (their pixels are checked in capture-marked).
    expect(readFileSync(capture.marked.path).equals(readFileSync(capture.screenshot.path))).toBe(
      false,
    );
    expect(capture.tiles?.length).toBeGreaterThan(1);
  });

  it("reports the box of a known button where the page puts it, within 1 px", async () => {
    const capture = await take("/landing.html");
    expectBox(boxOf(capture, "#cta"), { x: 40, y: 200, width: 180, height: 48 });
    expectBox(boxOf(capture, "#title"), { x: 40, y: 96, width: 600, height: 48 });
    expectBox(boxOf(capture, "#hero"), { x: 40, y: 300, width: 200, height: 100 });
  });

  it("reports the fixed header where it is, and an element below the first screen by its place in the page", async () => {
    const capture = await take("/landing.html");
    expectBox(boxOf(capture, "#logo"), { x: 16, y: 12, width: 120, height: 40 });
    // 1500 is below the 900 px of the first screen: a box relative to the viewport would be wrong.
    expectBox(boxOf(capture, "#far"), { x: 40, y: 1500, width: 180, height: 48 });
  });

  it("reports page coordinates even when the page has scrolled itself", async () => {
    const capture = await take("/scrolled.html");
    expectBox(boxOf(capture, "#logo"), { x: 16, y: 12, width: 120, height: 40 });
    expectBox(boxOf(capture, "#cta"), { x: 40, y: 200, width: 180, height: 48 });
  });

  it("gives the same elements, with the same numbers, when it captures the same page twice", async () => {
    const first = await take("/landing.html");
    const second = await take("/landing.html");
    expect(second.elements).toEqual(first.elements);
    expect(first.elements.map((element) => Number(element.mark))).toEqual(
      first.elements.map((_, index) => index + 1),
    );
  });

  it("numbers the elements in reading order and gives each its tag, role and name", async () => {
    const { elements } = await take("/landing.html");
    expect(elements.map((element) => element.selector)).toEqual([
      "#logo",
      "#title",
      "#cta",
      "#hero",
      "#far",
    ]);
    expect(elements.map((element) => [element.tag, element.role, element.name])).toEqual([
      ["a", "link", "Logo"],
      ["h1", "heading", "Title"],
      ["button", "button", "Buy now"],
      ["img", "img", "Hero"],
      ["a", "link", "Far away"],
    ]);
  });
});

describe("a capture on a sharper screen", () => {
  it("makes a bigger picture, and keeps the boxes in CSS pixels", async () => {
    const normal = await take("/landing.html");
    const sharp = await take("/landing.html", { viewport: sharpDesktop });
    expect(sharp.screenshot).toMatchObject({ width: 2880, height: 4800 });
    // Same page and same screen name, but another pixel ratio: it must not overwrite the first picture.
    expect(sharp.screenshot.path).not.toBe(normal.screenshot.path);
    expect(existsSync(normal.screenshot.path)).toBe(true);
    expectBox(boxOf(sharp, "#cta"), { x: 40, y: 200, width: 180, height: 48 });
    expect(sharp.elements.map((element) => element.selector)).toEqual(
      normal.elements.map((element) => element.selector),
    );
  });
});

describe("which elements are numbered", () => {
  it("leaves out what the visitor cannot see, and keeps what is visible even for a screen reader", async () => {
    const { elements } = await take("/hidden.html");
    expect(elements.map((element) => element.selector).sort()).toEqual(["#av", "#v1", "#v2"]);
  });

  it("numbers a row from left to right, and the rows from top to bottom", async () => {
    const { elements } = await take("/order.html");
    expect(elements.map((element) => element.selector)).toEqual(["#b", "#a", "#c"]);
  });

  it("does not take the part of a control as an element of its own", async () => {
    const { elements } = await take("/nested.html");
    // A text in a button, an image in a link and a text in a heading belong to the control or the heading.
    expect(elements.map((element) => element.selector)).toEqual(["#btn", "#lnk", "#head", "#para"]);
    expect(elements.map((element) => element.name)).toEqual([
      "Pay now",
      "Home page",
      "A heading",
      "Own text inline",
    ]);
  });
});

describe("selectors", () => {
  it("gives every element a selector that finds exactly that element, whatever the ids and classes look like", async () => {
    const { capture, result } = await takeAndInspect("/hostile.html", (page, finished) =>
      page.evaluate(
        (selectors) =>
          selectors.map((selector) => {
            const found = document.querySelectorAll(selector);
            const text = (found[0]?.textContent ?? "").replace(/\s+/g, " ").trim();
            return { selector, count: found.length, text };
          }),
        finished.elements.map((element) => element.selector),
      ),
    );
    expect(capture.elements).toHaveLength(11);
    for (const entry of result) {
      expect(entry.count, entry.selector).toBe(1);
    }
    // The selector found the element that was numbered, not another one.
    expect(result.map((entry) => entry.text)).toEqual(
      capture.elements.map((element) => element.name ?? ""),
    );
  });

  it("escapes what a selector cannot hold, and tells two elements with the same id apart", async () => {
    const { elements } = await take("/hostile.html");
    const selectors = elements.map((element) => element.selector);
    expect(selectors).toContain(String.raw`#x\:y\.z\[0\]`);
    expect(selectors).toContain(String.raw`#a\ b`);
    expect(new Set(selectors).size).toBe(selectors.length);
    const dups = elements.filter((element) => element.name?.startsWith("dup"));
    expect(dups).toHaveLength(2);
    expect(dups.map((element) => element.selector)).not.toContain("#dup");
    expect(dups[0]?.box).not.toEqual(dups[1]?.box);
  });

  it("never gives a selector longer than the limit, and leaves out the element that has no short one", async () => {
    const { elements } = await take("/deep.html");
    for (const element of elements)
      expect(element.selector.length).toBeLessThanOrEqual(SELECTOR_MAX);
    expect(elements.map((element) => element.name)).toEqual(["ok"]);
  });
});
