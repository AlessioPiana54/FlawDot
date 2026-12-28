import { describe, expect, it } from "vitest";
import { imageOf } from "../src/geometry.js";

const shot = (width: number, height: number) => ({ path: "/s.png", width, height });

describe("imageOf: the size and the density of a screenshot", () => {
  it("is null for a page with no screenshot", () => {
    expect(imageOf({ viewport: "desktop", screenshot: null })).toBeNull();
  });

  it("takes the density from the width of the viewport that the page was captured with", () => {
    expect(
      imageOf({ viewport: "desktop", viewportWidth: 1280, screenshot: shot(2560, 1600) }),
    ).toEqual({ width: 2560, height: 1600, scale: 2 });
  });

  it("falls back on the default width of the viewport for a report that does not say it", () => {
    expect(imageOf({ viewport: "mobile", screenshot: shot(780, 1688) })).toEqual({
      width: 780,
      height: 1688,
      scale: 2,
    });
  });

  it("uses the scale that it is given over the other two", () => {
    expect(
      imageOf({ viewport: "desktop", viewportWidth: 1280, screenshot: shot(2560, 1600) }, 3)?.scale,
    ).toBe(3);
  });
});
