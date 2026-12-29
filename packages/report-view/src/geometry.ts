import {
  layoutAnnotation,
  type Annotation,
  type LayoutImage,
  type MarkTheme,
} from "@flawdot/annotation/browser";
import {
  DEFAULT_VIEWPORTS,
  type Finding,
  type ReportLanguage,
  type ReportPage,
} from "@flawdot/core-model";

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

export interface PlateLayout {
  image: LayoutImage;
  annotation: Annotation;
}

/**
 * Where the circles of a page go: the image and the marks, laid out by the code that lays them out on the PNG. The report
 * on a screen and the printed report both draw from this, so their circles are the same. Only the findings that have a
 * circle number are laid out. `null` when the page has no screenshot.
 */
export function layoutPlate(
  page: Pick<ReportPage, "viewport" | "viewportWidth" | "screenshot">,
  findings: readonly Finding[],
  language: ReportLanguage,
  theme: MarkTheme,
  scale?: number,
): PlateLayout | null {
  const image = imageOf(page, scale);
  if (image === null) return null;
  const numbered = findings.filter((finding) => finding.number !== null);
  return { image, annotation: layoutAnnotation(numbered, image, theme, language) };
}
