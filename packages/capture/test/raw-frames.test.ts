import { describe, expect, it } from "vitest";
import { SELECTOR_MAX } from "@flawdot/core-model";
import { FRAMES_LISTED_MAX, VISIT_TOTAL_MAX, parseFrames } from "../src/raw.js";

const good = {
  selector: "#f",
  content: { x: 5, y: 6, width: 300, height: 200 },
  scale: { x: 1, y: 1 },
};

describe("parseFrames: what the page says about its iframes, checked as if a stranger wrote it", () => {
  it("reads the iframes, how many there were and how many elements were looked at", () => {
    expect(parseFrames({ frames: [good], framesTotal: 3, visited: 40 })).toEqual({
      frames: [good],
      total: 3,
      visited: 40,
    });
  });

  it("builds the records key by key, so a key that the page added is not carried along", () => {
    const [read] = parseFrames({
      frames: [{ ...good, extra: 1, content: { ...good.content, more: 2 } }],
    }).frames;
    expect(read).toEqual(good);
  });

  it.each([
    ["no object", undefined],
    ["a string", "frames"],
    ["an object with no list", {}],
    ["a list that is not a list", { frames: "x" }],
  ])("gives nothing for %s", (_name, input) => {
    expect(parseFrames(input)).toEqual({ frames: [], total: 0, visited: 0 });
  });

  it.each([
    ["no selector", { ...good, selector: "" }],
    ["a selector that is not text", { ...good, selector: 4 }],
    ["a selector too long", { ...good, selector: "a".repeat(SELECTOR_MAX + 1) }],
    ["no content", { selector: "#f" }],
    ["a content that is not a number", { ...good, content: { ...good.content, x: "1" } }],
    ["a content that is not finite", { ...good, content: { ...good.content, y: Infinity } }],
    ["a width under 2", { ...good, content: { ...good.content, width: 1 } }],
    ["a height under 2", { ...good, content: { ...good.content, height: 0 } }],
    ["a record that is not an object", 7],
  ])("drops an iframe with %s, and keeps the others", (_name, bad) => {
    expect(parseFrames({ frames: [bad, good] }).frames).toEqual([good]);
  });

  it("reads the scale of an iframe, and takes it as 1 when there is none", () => {
    const scaled = { ...good, scale: { x: 0.5, y: 2 } };
    expect(parseFrames({ frames: [scaled] }).frames).toEqual([scaled]);
    const { scale: _scale, ...bare } = good;
    expect(parseFrames({ frames: [bare] }).frames).toEqual([good]);
  });

  it.each([
    ["a scale that is not a number", { x: "1", y: 1 }],
    ["a scale of zero", { x: 0, y: 1 }],
    ["a negative scale", { x: 1, y: -1 }],
    ["a scale that is not finite", { x: Infinity, y: 1 }],
    ["a scale that is not an object", 2],
  ])("drops an iframe with %s", (_name, scale) => {
    expect(parseFrames({ frames: [{ ...good, scale }, good] }).frames).toEqual([good]);
  });

  it("keeps the first iframes up to the limit", () => {
    const many = Array.from({ length: FRAMES_LISTED_MAX + 5 }, (_, i) => ({
      ...good,
      selector: `#f${String(i)}`,
    }));
    const { frames } = parseFrames({ frames: many });
    expect(frames).toHaveLength(FRAMES_LISTED_MAX);
    expect(frames[0]?.selector).toBe("#f0");
  });

  it("says there were at least as many iframes as it lists", () => {
    expect(parseFrames({ frames: [good, good], framesTotal: 1 }).total).toBe(2);
    expect(parseFrames({ frames: [good], framesTotal: "4" }).total).toBe(1);
    expect(parseFrames({ frames: [good], framesTotal: 2.5 }).total).toBe(1);
    expect(parseFrames({ frames: [good], framesTotal: -3 }).total).toBe(1);
  });

  it("reads the number of elements looked at only when it is a whole number within the limit", () => {
    expect(parseFrames({ visited: VISIT_TOTAL_MAX }).visited).toBe(VISIT_TOTAL_MAX);
    expect(parseFrames({ visited: VISIT_TOTAL_MAX + 1 }).visited).toBe(0);
    expect(parseFrames({ visited: -1 }).visited).toBe(0);
    expect(parseFrames({ visited: 1.5 }).visited).toBe(0);
    expect(parseFrames({ visited: "9" }).visited).toBe(0);
  });
});
