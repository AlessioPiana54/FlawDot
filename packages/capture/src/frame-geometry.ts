import { SELECTOR_MAX, type Box } from "@flawdot/core-model";
import type { RawElement, RawFrame } from "./set-of-marks.js";

// The geometry of the elements in an iframe. A script that runs in an iframe reports boxes from the start of its own
// document; the capture wants them in CSS pixels of the whole page, like every other box, and wants to leave out
// what the iframe does not show. This file is pure: the browser only supplies numbers.

export interface Point {
  x: number;
  y: number;
}

/** A part of the page, in CSS pixels of the whole page: what a document shows of itself, or what an iframe shows of its. */
export type Region = Box;

/** How many pixels of the page make one pixel of a document: 1 for the page, and less or more inside a scaled iframe. */
export interface Scale {
  x: number;
  y: number;
}

/** An element that shows less than this many pixels in a direction is not seen (a hairline), as in the page. */
const VISIBLE_MIN_PX = 2;

/**
 * Where the document of an iframe starts in the page, given where the document that holds the iframe starts and its
 * scale: the content of the iframe is told in the pixels of the document that holds it.
 */
export function childOrigin(parent: Point, parentScale: Scale, frame: RawFrame): Point {
  return {
    x: parent.x + parentScale.x * frame.content.x,
    y: parent.y + parentScale.y * frame.content.y,
  };
}

/** The scale of the document of an iframe: the one of the document that holds it, and the one of the iframe itself. */
export function childScale(parent: Scale, frame: RawFrame): Scale {
  return { x: parent.x * frame.scale.x, y: parent.y * frame.scale.y };
}

const overlap = (aStart: number, aSize: number, bStart: number, bSize: number): number =>
  Math.min(aStart + aSize, bStart + bSize) - Math.max(aStart, bStart);

/**
 * What of the iframe can be seen: its content, cut to what the document that holds it shows (for the top page, the part
 * that the picture shows). Null when too little of it is left to be seen.
 */
export function childRegion(
  parent: Region,
  origin: Point,
  parentScale: Scale,
  frame: RawFrame,
): Region | null {
  const own: Region = {
    x: origin.x,
    y: origin.y,
    width: parentScale.x * frame.content.width,
    height: parentScale.y * frame.content.height,
  };
  const width = overlap(own.x, own.width, parent.x, parent.width);
  const height = overlap(own.y, own.height, parent.y, parent.height);
  if (width < VISIBLE_MIN_PX || height < VISIBLE_MIN_PX) return null;
  return {
    x: Math.max(own.x, parent.x),
    y: Math.max(own.y, parent.y),
    width,
    height,
  };
}

/** Whether a box (in the page) shows in the region: at least 2 pixels of it in each direction. */
export function intersects(box: Box, region: Region): boolean {
  return (
    overlap(box.x, box.width, region.x, region.width) >= VISIBLE_MIN_PX &&
    overlap(box.y, box.height, region.y, region.height) >= VISIBLE_MIN_PX
  );
}

/**
 * The elements that an iframe reported, as elements of the page: the selector of the iframe in front (`prefix`, which
 * ends with the separator), the box moved by where the document starts, the order shifted after what came before,
 * and nothing that the iframe does not show. The boxes are not cut to the region: a box that is whole matches the box
 * that is measured for a finding of axe on the same element.
 */
export function placeElements(
  elements: readonly RawElement[],
  where: { prefix: string; origin: Point; scale: Scale; region: Region; domOffset: number },
): RawElement[] {
  const placed: RawElement[] = [];
  for (const element of elements) {
    const selector = element.selector === "" ? "" : where.prefix + element.selector;
    if (selector.length > SELECTOR_MAX) continue;
    const box: Box = {
      x: where.origin.x + where.scale.x * element.box.x,
      y: where.origin.y + where.scale.y * element.box.y,
      width: where.scale.x * element.box.width,
      height: where.scale.y * element.box.height,
    };
    if (!intersects(box, where.region)) continue;
    placed.push({ ...element, selector, box, domIndex: element.domIndex + where.domOffset });
  }
  return placed;
}
