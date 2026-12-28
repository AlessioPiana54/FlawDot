import { DEFAULT_VIEWPORTS, type ReportPage } from "@flawdot/core-model";
import type { LayoutImage } from "@flawdot/annotation/browser";

/**
 * The size of the screenshot of a page and its density, which is what the PNG is laid out with: the screenshot is as
 * wide as the viewport times the pixel ratio, so `scale` is the one the annotator computed. `null` when the page has
 * no screenshot (the capture failed, or the run never got there). `scale` replaces the computed one when it is given.
 */
export function imageOf(
  page: Pick<ReportPage, "viewport" | "viewportWidth" | "screenshot">,
  scale?: number,
): LayoutImage | null {
  if (page.screenshot === null) return null;
  const { width, height } = page.screenshot;
  return {
    width,
    height,
    scale: scale ?? width / (page.viewportWidth ?? DEFAULT_VIEWPORTS[page.viewport].width),
  };
}
