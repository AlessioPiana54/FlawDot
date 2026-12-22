import { describe, expect, it } from "vitest";
import { SELECTOR_MAX } from "@flawdot/core-model";
import {
  childOrigin,
  childRegion,
  childScale,
  intersects,
  placeElements,
  type Region,
} from "../src/frame-geometry.js";
import type { RawElement, RawFrame } from "../src/set-of-marks.js";

const frame = (
  x: number,
  y: number,
  width: number,
  height: number,
  scale = { x: 1, y: 1 },
): RawFrame => ({
  selector: "#f",
  content: { x, y, width, height },
  scale,
});

const ONE = { x: 1, y: 1 };

const raw = (domIndex: number, selector: string, x: number, y: number): RawElement => ({
  domIndex,
  kind: "interactive",
  selector,
  tag: "button",
  role: "button",
  name: null,
  box: { x, y, width: 30, height: 12 },
});

describe("childOrigin: where the document of an iframe starts, in the page", () => {
  it("adds the start of its content to the start of the document that holds it", () => {
    expect(childOrigin({ x: 0, y: 0 }, ONE, frame(55, 105, 300, 200))).toEqual({ x: 55, y: 105 });
    expect(childOrigin({ x: 55, y: 105 }, ONE, frame(10, 70, 150, 60))).toEqual({ x: 65, y: 175 });
  });
});

describe("childRegion: what of an iframe can be seen", () => {
  const origin = { x: 55, y: 105 };

  it("is the whole content of the iframe when the parent shows all of it", () => {
    const parent: Region = { x: 0, y: 0, width: 1440, height: 5000 };
    expect(childRegion(parent, origin, ONE, frame(55, 105, 300, 200))).toEqual({
      x: 55,
      y: 105,
      width: 300,
      height: 200,
    });
  });

  it("is only the part that the document that holds the iframe shows", () => {
    const parent: Region = { x: 0, y: 0, width: 200, height: 150 };
    expect(childRegion(parent, origin, ONE, frame(55, 105, 300, 200))).toEqual({
      x: 55,
      y: 105,
      width: 145,
      height: 45,
    });
  });

  it("is nothing when the iframe is out of what its parent shows, or less than 2 pixels of it", () => {
    const parent: Region = { x: 0, y: 0, width: 100, height: 100 };
    expect(childRegion(parent, { x: 300, y: 0 }, ONE, frame(300, 0, 50, 50))).toBeNull();
    expect(childRegion(parent, { x: 99, y: 0 }, ONE, frame(99, 0, 50, 50))).toBeNull();
    expect(childRegion(parent, { x: 98, y: 0 }, ONE, frame(98, 0, 50, 50))).not.toBeNull();
  });
});

describe("intersects: does a box show in what the iframe shows", () => {
  const region: Region = { x: 100, y: 100, width: 100, height: 100 };

  it("is true for a box inside, and for one that crosses the edge by at least 2 pixels", () => {
    expect(intersects({ x: 120, y: 120, width: 10, height: 10 }, region)).toBe(true);
    expect(intersects({ x: 90, y: 120, width: 12, height: 10 }, region)).toBe(true);
    expect(intersects({ x: 195, y: 195, width: 30, height: 30 }, region)).toBe(true);
  });

  it("is false for a box outside, one that touches the edge, or one that shows less than 2 pixels", () => {
    expect(intersects({ x: 250, y: 120, width: 10, height: 10 }, region)).toBe(false);
    expect(intersects({ x: 90, y: 120, width: 10, height: 10 }, region)).toBe(false);
    expect(intersects({ x: 90, y: 120, width: 11, height: 10 }, region)).toBe(false);
    expect(intersects({ x: 120, y: 199, width: 10, height: 10 }, region)).toBe(false);
  });
});

describe("placeElements: the elements of an iframe, in the page", () => {
  const region: Region = { x: 55, y: 105, width: 300, height: 200 };
  const base = {
    prefix: "#f |> ",
    origin: { x: 55, y: 105 },
    scale: { x: 1, y: 1 },
    region,
    domOffset: 100,
  };

  it("puts the selector of the iframe in front, moves the box to the page and shifts the order", () => {
    const [placed] = placeElements([raw(0, "#inner", 40, 30)], base);
    expect(placed).toMatchObject({
      domIndex: 100,
      selector: "#f |> #inner",
      box: { x: 95, y: 135, width: 30, height: 12 },
    });
  });

  it("scales the box of an element in an iframe that is drawn smaller or larger than its own size", () => {
    const [placed] = placeElements([raw(0, "#inner", 40, 30)], {
      ...base,
      scale: { x: 0.5, y: 2 },
    });
    expect(placed?.box).toEqual({ x: 75, y: 165, width: 15, height: 24 });
  });

  it("keeps the order of the elements, after the ones that came before", () => {
    const placed = placeElements([raw(0, "#a", 1, 1), raw(3, "#b", 2, 2)], base);
    expect(placed.map((element) => element.domIndex)).toEqual([100, 103]);
  });

  it("keeps an element with no selector without one, and drops one whose selector is too long", () => {
    const long = `#${"a".repeat(SELECTOR_MAX)}`;
    const placed = placeElements([raw(0, "", 1, 1), raw(1, long, 1, 1), raw(2, "#c", 1, 1)], base);
    expect(placed.map((element) => element.selector)).toEqual(["", "#f |> #c"]);
  });

  it("drops what the iframe does not show, and does not change the box of what it keeps", () => {
    const placed = placeElements(
      [raw(0, "#in", 10, 10), raw(1, "#below", 10, 500), raw(2, "#edge", 290, 10)],
      base,
    );
    expect(placed.map((element) => element.selector)).toEqual(["#f |> #in", "#f |> #edge"]);
    expect(placed[1]?.box).toEqual({ x: 345, y: 115, width: 30, height: 12 });
  });

  it("does not change what it is given", () => {
    const input = [raw(0, "#a", 1, 1)];
    placeElements(input, base);
    expect(input[0]).toEqual(raw(0, "#a", 1, 1));
  });
});

describe("childScale: how much bigger the pixels of an iframe are than the ones of the page", () => {
  it("is one for an iframe that is drawn at its own size", () => {
    expect(childScale({ x: 1, y: 1 }, frame(0, 0, 10, 10))).toEqual({ x: 1, y: 1 });
  });

  it("multiplies the scale of the iframe by the one of the document that holds it, in each direction", () => {
    expect(childScale({ x: 0.5, y: 2 }, frame(0, 0, 10, 10, { x: 0.5, y: 0.25 }))).toEqual({
      x: 0.25,
      y: 0.5,
    });
  });
});

describe("childOrigin and childRegion inside an iframe that is drawn at another size", () => {
  it("count the content of an iframe in the pixels of the document that holds it, which are the ones of the page times its scale", () => {
    const held = frame(10, 20, 100, 50);
    expect(childOrigin({ x: 100, y: 200 }, { x: 0.5, y: 2 }, held)).toEqual({ x: 105, y: 240 });
    const parent: Region = { x: 0, y: 0, width: 1000, height: 1000 };
    expect(childRegion(parent, { x: 105, y: 240 }, { x: 0.5, y: 2 }, held)).toEqual({
      x: 105,
      y: 240,
      width: 50,
      height: 100,
    });
  });
});
