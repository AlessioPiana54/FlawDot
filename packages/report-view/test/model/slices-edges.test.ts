import type { PlacedMark } from "@flawdot/annotation/browser";
import { describe, expect, it } from "vitest";
import { CONTENT_WIDTH_PX, SLICE_HEIGHT_PX, marksIn, planSlices } from "../../src/model/slices.js";

const mark = (cy: number, radius = 17, extra: Partial<PlacedMark> = {}): PlacedMark => ({
  number: 1,
  severity: "critical",
  direction: "nw",
  center: { x: 100, y: cy },
  radius,
  ring: 2,
  bracket: { x: 80, y: cy - radius, width: 2 * radius, height: 2 * radius },
  arm: 6,
  arrow: null,
  ...extra,
});

const tall = { width: 1440, height: 15000, scale: 1 };
const maxHeight = Math.floor(SLICE_HEIGHT_PX / (CONTENT_WIDTH_PX / 1440));

describe("planSlices: the edges of a cut", () => {
  it("leaves the cut where it is when a circle ends exactly on it", () => {
    const resting = mark(maxHeight - 19, 17); // the disc goes from maxHeight-38 to maxHeight
    expect(planSlices(tall, [resting])[0]?.height).toBe(maxHeight);
  });

  it("cuts above the disc, never inside it, when the top of the disc is not a whole pixel", () => {
    const [first] = planSlices(tall, [mark(maxHeight - 5.5, 17)]);
    expect(first?.height).toBe(Math.floor(maxHeight - 5.5 - 19));
  });

  it("does not move the end of the picture for a circle that goes past it", () => {
    const image = { width: 1440, height: 1000, scale: 1 };
    expect(planSlices(image, [mark(995, 17)])).toEqual([{ top: 0, height: 1000 }]);
  });
});

describe("marksIn: the edges of a slice", () => {
  const slice = { top: 1000, height: 500 };

  it("leaves out a mark that ends exactly where the slice starts", () => {
    expect(marksIn([mark(1000 - 19)], slice)).toEqual([]);
  });

  it("leaves out a mark that starts exactly where the slice ends", () => {
    expect(marksIn([mark(1500 + 19)], slice)).toEqual([]);
  });

  it("takes a mark by its arrow when the disc and the frame are not on the slice", () => {
    const pointing = mark(100, 17, {
      arrow: { from: { x: 100, y: 120 }, to: { x: 110, y: 1200 }, ux: 0, uy: 1 },
    });
    expect(marksIn([pointing], slice)).toHaveLength(1);
  });
});
