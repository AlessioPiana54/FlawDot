import type { LayoutImage, PlacedMark } from "@flawdot/annotation/browser";

/**
 * The A4 sheet of the printed report. The margins are the ones that the exporter gives to the PDF, so that the sheet and
 * the stylesheet agree; the bottom one is wide because the page numbers go there.
 */
export const PRINT_PAGE = {
  marginMm: { top: 14, right: 14, bottom: 18, left: 14 },
} as const;

/** The width of the printable area (182 mm = 687.9 CSS px), a hair under so that it never overflows by a pixel. */
export const CONTENT_WIDTH_PX = 686;

/**
 * The tallest slice of a screenshot, in CSS px. The printable area is 265 mm (1001 px) high: what is left goes to the
 * heading, the scores, the key of the circles and the caption that come before the first slice of a page.
 */
export const SLICE_HEIGHT_PX = 760;

/** A cut is moved up above a circle only if that keeps at least this part of the slice; else the page would be wasted. */
export const MIN_CUT_FRACTION = 0.6;

/** A part of the screenshot, in pixels of the image. */
export interface Slice {
  top: number;
  height: number;
}

/** How wide the screenshot is printed: the width of the page, but never bigger than it is on the screen. */
export function displayWidthOf(image: LayoutImage): number {
  return Math.min(CONTENT_WIDTH_PX, image.width / image.scale);
}

interface Span {
  top: number;
  bottom: number;
}

const discOf = (mark: PlacedMark): Span => {
  const reach = mark.radius + mark.ring;
  return { top: mark.center.y - reach, bottom: mark.center.y + reach };
};

/** Everything that is drawn for a mark: its disc, its frame and its arrow. */
const extentOf = (mark: PlacedMark): Span => {
  const disc = discOf(mark);
  const ys = [disc.top, disc.bottom, mark.bracket.y, mark.bracket.y + mark.bracket.height];
  if (mark.arrow !== null) ys.push(mark.arrow.from.y, mark.arrow.to.y);
  return { top: Math.min(...ys), bottom: Math.max(...ys) };
};

/**
 * Cuts a tall screenshot in slices that each fit a page, from the top. A cut that would go through the disc of a numbered
 * circle is moved up to the top of the disc, so that no number is cut in two; if the disc is so high that this would waste
 * the page, the cut is made where it falls. The slices tile the image with no gap and no overlap.
 */
export function planSlices(image: LayoutImage, marks: readonly PlacedMark[]): Slice[] {
  const k = displayWidthOf(image) / image.width;
  const maxHeight = Math.max(1, Math.floor(SLICE_HEIGHT_PX / k));
  const discs = marks.map(discOf);
  const slices: Slice[] = [];
  let top = 0;
  while (top < image.height) {
    let end = Math.min(top + maxHeight, image.height);
    if (end < image.height) {
      for (;;) {
        const through = discs.filter((disc) => disc.top < end && disc.bottom > end);
        if (through.length === 0) break;
        const cut = Math.floor(Math.min(...through.map((disc) => disc.top)));
        if (cut - top < MIN_CUT_FRACTION * maxHeight) break;
        end = cut;
      }
    }
    slices.push({ top, height: end - top });
    top = end;
  }
  return slices;
}

/** The marks that are drawn on a slice: the ones that are partly on it are drawn on both slices that they touch. */
export function marksIn(marks: readonly PlacedMark[], slice: Slice): PlacedMark[] {
  return marks.filter((mark) => {
    const extent = extentOf(mark);
    return extent.bottom > slice.top && extent.top < slice.top + slice.height;
  });
}
