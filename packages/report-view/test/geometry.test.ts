import { DEFAULT_THEME, layoutAnnotation } from "@flawdot/annotation/browser";
import { describe, expect, it } from "vitest";
import { imageOf, layoutPlate } from "../src/geometry.js";
import { finding } from "./support/fixtures.js";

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

describe("layoutPlate: where the circles go on a screenshot", () => {
  const page = { viewport: "desktop" as const, screenshot: shot(1440, 900) };
  const found = [
    finding(1, "critical", { box: [300, 200, 200, 60] }),
    finding(2, "low", { box: [700, 300, 150, 50] }),
  ];

  it("is null for a page with no screenshot", () => {
    expect(
      layoutPlate({ viewport: "desktop", screenshot: null }, found, "en", DEFAULT_THEME),
    ).toBeNull();
  });

  it("lays the marks out as the PNG does, with the image of the page", () => {
    const layout = layoutPlate(page, found, "en", DEFAULT_THEME);
    const image = imageOf(page)!;
    expect(layout?.image).toEqual(image);
    expect(layout?.annotation).toEqual(layoutAnnotation(found, image, DEFAULT_THEME, "en"));
  });

  it("leaves out the findings that have no circle number", () => {
    const withoutNumber = finding(null, "low", { seed: 9 });
    const layout = layoutPlate(page, [...found, withoutNumber], "en", DEFAULT_THEME);
    expect(layout?.annotation.marks.map((mark) => mark.number)).toEqual([1, 2]);
  });

  it("takes the density that it is given", () => {
    expect(layoutPlate(page, found, "en", DEFAULT_THEME, 2)?.image.scale).toBe(2);
  });
});
