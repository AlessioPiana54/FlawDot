import { SEVERITIES, type ReportLanguage, type Severity } from "@flawdot/core-model";
import type { LayoutImage, Rect } from "./geometry.js";
import { DIGIT_HEIGHT, GLYPH_UNITS } from "./glyphs.generated.js";
import { layoutText, type PlacedText } from "./glyphs.js";
import type { MarkTheme } from "./theme.js";

// The legend is the second code of severity: the size of a disc says it, and the label of the legend says it again, so
// that a color is never the only way to tell the three apart (the "Two Codes" rule of DESIGN.md).

export interface LegendItem {
  readonly severity: Severity;
  readonly disc: { readonly cx: number; readonly cy: number; readonly r: number };
  readonly labelX: number;
  /** The line the letters stand on. */
  readonly labelBaseline: number;
  readonly label: PlacedText;
}

export interface PlacedLegend {
  readonly plate: Rect;
  readonly items: readonly LegendItem[];
}

export interface LegendOptions {
  /** The language of the labels; English if not given. */
  readonly language?: ReportLanguage;
  /** Areas of the picture that the legend should not cover (the frames of the elements). */
  readonly avoid?: readonly Rect[];
}

/** The area of the part of `a` that lies on `b`. */
function overlapArea(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Where the legend goes: a plate in a corner with one disc and one label for each severity. It is in the bottom right
 * corner unless that covers an element of `avoid`; then the bottom left, the top right and the top left, and the middle
 * of the bottom and of the top edge, are tried in this order; if every place covers something, the one that covers the
 * least. Nothing is drawn if the image is too
 * small to hold it with its margins.
 */
export function measureLegend(
  image: LayoutImage,
  theme: MarkTheme,
  options: LegendOptions = {},
): PlacedLegend | null {
  const { legend } = theme;
  const s = image.scale;
  const names = legend.labels[options.language ?? "en"];
  const labels = SEVERITIES.map((severity) => ({
    severity,
    label: layoutText(names[severity], legend.fontSize * s),
    diameter: legend.discDiameters[severity] * s,
  }));

  const rowHeight = Math.max(...labels.map((item) => item.diameter), legend.fontSize * s);
  const itemsWidth = labels.reduce(
    (sum, item) => sum + item.diameter + legend.labelGap * s + item.label.width,
    0,
  );
  const width = itemsWidth + legend.itemGap * s * (labels.length - 1) + legend.padding * s * 2;
  const height = rowHeight + legend.padding * s * 2;
  const margin = legend.margin * s;
  if (width + margin * 2 > image.width || height + margin * 2 > image.height) return null;

  const right = image.width - margin - width;
  const bottom = image.height - margin - height;
  const corners: readonly Rect[] = [
    { x: right, y: bottom, width, height },
    { x: margin, y: bottom, width, height },
    { x: right, y: margin, width, height },
    { x: margin, y: margin, width, height },
    { x: (image.width - width) / 2, y: bottom, width, height },
    { x: (image.width - width) / 2, y: margin, width, height },
  ];
  const covered = (corner: Rect): number =>
    (options.avoid ?? []).reduce((sum, area) => sum + overlapArea(corner, area), 0);
  let plate: Rect = corners[0] as Rect;
  let least = covered(plate);
  for (const corner of corners.slice(1)) {
    if (least === 0) break;
    const area = covered(corner);
    if (area < least) {
      plate = corner;
      least = area;
    }
  }
  const cy = plate.y + height / 2;
  const capHeight = (DIGIT_HEIGHT * legend.fontSize * s) / GLYPH_UNITS;
  let pen = plate.x + legend.padding * s;
  const items = labels.map((item): LegendItem => {
    const placed: LegendItem = {
      severity: item.severity,
      disc: { cx: pen + item.diameter / 2, cy, r: item.diameter / 2 },
      labelX: pen + item.diameter + legend.labelGap * s,
      labelBaseline: cy + capHeight / 2,
      label: item.label,
    };
    pen += item.diameter + legend.labelGap * s + item.label.width + legend.itemGap * s;
    return placed;
  });
  return { plate, items };
}
