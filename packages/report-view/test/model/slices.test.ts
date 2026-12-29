import type { PlacedMark } from "@flawdot/annotation/browser";
import { describe, expect, it } from "vitest";
import {
  CONTENT_WIDTH_PX,
  SLICE_HEIGHT_PX,
  displayWidthOf,
  marksIn,
  planSlices,
} from "../../src/model/slices.js";

/** A mark whose disc is centred at `cy`: the frame and the arrow are inside the disc, so only the disc is tested. */
const mark = (
  number: number,
  cy: number,
  radius = 17,
  extra: Partial<PlacedMark> = {},
): PlacedMark => ({
  number,
  severity: "critical",
  direction: "nw",
  center: { x: 100, y: cy },
  radius,
  ring: 2,
  bracket: { x: 100 - radius, y: cy - radius, width: 2 * radius, height: 2 * radius },
  arm: 6,
  arrow: null,
  ...extra,
});

const tall = { width: 1440, height: 15000, scale: 1 };

describe("displayWidthOf: how wide a screenshot is printed", () => {
  it("fits the width of the page for a wide screenshot", () => {
    expect(displayWidthOf(tall)).toBe(CONTENT_WIDTH_PX);
  });

  it("never prints a screenshot bigger than it is on the screen", () => {
    expect(displayWidthOf({ width: 780, height: 3000, scale: 2 })).toBe(390);
  });
});

describe("planSlices: where a tall screenshot is cut", () => {
  it("is one slice when the screenshot fits a page", () => {
    expect(planSlices({ width: 1440, height: 900, scale: 1 }, [])).toEqual([
      { top: 0, height: 900 },
    ]);
  });

  it("tiles the whole picture with no gap and no overlap, and no slice is taller than a page", () => {
    for (const image of [
      tall,
      { width: 1440, height: 16384, scale: 1 },
      { width: 780, height: 30000, scale: 2 },
      { width: 768, height: 7001, scale: 1 },
      { width: 390, height: 1, scale: 1 },
    ]) {
      const slices = planSlices(image, []);
      const k = displayWidthOf(image) / image.width;
      let at = 0;
      for (const slice of slices) {
        expect(slice.top).toBe(at);
        expect(slice.height).toBeGreaterThan(0);
        expect(slice.height * k).toBeLessThanOrEqual(SLICE_HEIGHT_PX + 1e-6);
        at += slice.height;
      }
      expect(at).toBe(image.height);
    }
  });

  it("cuts a 15000 px desktop page in as many slices as the page height asks for", () => {
    const maxHeight = Math.floor(SLICE_HEIGHT_PX / (CONTENT_WIDTH_PX / 1440));
    expect(planSlices(tall, [])).toHaveLength(Math.ceil(15000 / maxHeight));
  });

  it("moves a cut up, above a circle that it would go through", () => {
    const maxHeight = Math.floor(SLICE_HEIGHT_PX / (CONTENT_WIDTH_PX / 1440));
    const straddling = mark(1, maxHeight - 5, 17); // disc from maxHeight-24 to maxHeight+14
    const [first] = planSlices(tall, [straddling]);
    expect(first?.height).toBe(Math.floor(maxHeight - 5 - 17 - 2));
  });

  it("cuts straight through when the circle is so high that moving up would waste the page", () => {
    const maxHeight = Math.floor(SLICE_HEIGHT_PX / (CONTENT_WIDTH_PX / 1440));
    const high = mark(1, maxHeight - 100, 700); // a huge disc: it goes through the cut and starts near the top
    const [first] = planSlices(tall, [high]);
    expect(first?.height).toBe(maxHeight);
  });

  it("leaves the cut where it is when a circle only touches it", () => {
    const maxHeight = Math.floor(SLICE_HEIGHT_PX / (CONTENT_WIDTH_PX / 1440));
    const touching = mark(1, maxHeight + 17 + 2, 17); // disc starts exactly at the cut
    expect(planSlices(tall, [touching])[0]?.height).toBe(maxHeight);
  });

  it("goes on moving the cut when another circle is in the way", () => {
    const maxHeight = Math.floor(SLICE_HEIGHT_PX / (CONTENT_WIDTH_PX / 1440));
    const lower = mark(1, maxHeight, 17);
    const higher = mark(2, maxHeight - 30, 17); // reaches down to the top of the first
    const [first] = planSlices(tall, [lower, higher]);
    expect(first?.height).toBe(maxHeight - 30 - 17 - 2);
  });

  it("is the same whatever the order of the marks", () => {
    const marks = [mark(1, 1500), mark(2, 1590), mark(3, 3100)];
    expect(planSlices(tall, [...marks].reverse())).toEqual(planSlices(tall, marks));
  });
});

describe("marksIn: which marks are drawn on a slice", () => {
  it("keeps the marks that are on the slice and leaves out the others", () => {
    const marks = [mark(1, 100), mark(2, 1000), mark(3, 2000)];
    expect(marksIn(marks, { top: 800, height: 600 }).map((m) => m.number)).toEqual([2]);
  });

  it("draws a mark that is cut by the edge on both slices", () => {
    const edge = mark(1, 1000, 17);
    expect(marksIn([edge], { top: 0, height: 1000 })).toHaveLength(1);
    expect(marksIn([edge], { top: 1000, height: 500 })).toHaveLength(1);
  });

  it("counts the frame and the arrow of a mark, not only its disc", () => {
    const far = mark(1, 100, 17, {
      bracket: { x: 80, y: 900, width: 100, height: 200 },
      arrow: { from: { x: 100, y: 120 }, to: { x: 110, y: 900 }, ux: 0, uy: 1 },
    });
    expect(marksIn([far], { top: 1000, height: 300 })).toHaveLength(1);
    expect(marksIn([far], { top: 2000, height: 300 })).toHaveLength(0);
  });
});
