import { useMemo, type KeyboardEvent } from "react";
import {
  DEFAULT_THEME,
  layoutAnnotation,
  renderMarksBody,
  type MarkTheme,
} from "@flawdot/annotation/browser";
import type { Finding, FindingId, ReportLanguage, ReportPage } from "@flawdot/core-model";
import { moveFocus, type FocusStep } from "./focus-move.js";
import { fmt } from "./format.js";
import { imageOf } from "./geometry.js";
import type { Labels } from "./labels/index.js";

export interface PlateProps {
  /** The address of the screenshot without marks: the report draws the marks itself. */
  src: string;
  page: Pick<ReportPage, "viewport" | "viewportWidth" | "screenshot">;
  /** The findings that are not ignored, with their circle numbers. The ones with no number are not drawn. */
  findings: readonly Finding[];
  language: ReportLanguage;
  labels: Labels;
  selectedId: FindingId | null;
  onSelect?: ((id: FindingId) => void) | undefined;
  /** Colours and sizes of the marks. They go into the drawing as they are: never build them from untrusted input. */
  theme?: MarkTheme | undefined;
  /** Replaces the density worked out from the screenshot and the width of its viewport. */
  scale?: number | undefined;
}

const MIN_TARGET_PX = 24;
const MOVES: Readonly<Record<string, FocusStep>> = {
  ArrowRight: "next",
  ArrowDown: "next",
  ArrowLeft: "previous",
  ArrowUp: "previous",
  Home: "first",
  End: "last",
};

/**
 * The screenshot with the circles over it. The circles are drawn by the same code that draws them on the PNG, inside
 * one SVG as big as the screenshot, so they are where the PNG has them and they grow and shrink with the image. Over
 * each one lies a button, which is what the keyboard and the screen reader get; it is never smaller than 24 px.
 */
export function Plate({
  src,
  page,
  findings,
  language,
  labels,
  selectedId,
  onSelect,
  theme = DEFAULT_THEME,
  scale,
}: PlateProps) {
  const { screenshot, viewport, viewportWidth } = page;
  const image = useMemo(
    () => imageOf({ screenshot, viewport, viewportWidth }, scale),
    [screenshot, viewport, viewportWidth, scale],
  );
  const annotation = useMemo(
    () =>
      image === null
        ? null
        : layoutAnnotation(
            findings.filter((finding) => finding.number !== null),
            image,
            theme,
            language,
          ),
    [findings, image, theme, language],
  );
  if (image === null || annotation === null) return null;

  const byNumber = new Map<number, Finding>();
  for (const finding of findings) {
    if (finding.number !== null) byNumber.set(finding.number, finding);
  }
  // The circles that have a button, in the order of their numbers.
  const shown = annotation.marks.flatMap((mark) => {
    const finding = byNumber.get(mark.number);
    return finding === undefined ? [] : [{ mark, finding }];
  });
  // The one button in the tab order is the selected circle, or else the first one.
  const tabbable = (shown.find(({ finding }) => finding.id === selectedId) ?? shown[0])?.mark;
  // The legend is the one under the plate, in HTML; the layout still keeps room for it so the circles do not move.
  const body = renderMarksBody({ ...annotation, legend: null }, image, theme);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const step = MOVES[event.key];
    if (step !== undefined) moveFocus(event, step, onSelect);
  };

  return (
    <div
      className="fd-plate"
      role="group"
      aria-label={labels.plate.group}
      style={{ aspectRatio: `${image.width} / ${image.height}` }}
      onKeyDown={onKeyDown}
    >
      <img className="fd-plate__image" src={src} alt="" width={image.width} height={image.height} />
      <svg
        className="fd-plate__marks"
        viewBox={`0 0 ${image.width} ${image.height}`}
        aria-hidden="true"
        focusable="false"
      >
        <g dangerouslySetInnerHTML={{ __html: body }} />
      </svg>
      {shown.map(({ mark, finding }) => {
        const diameter = (2 * (mark.radius + mark.ring)) / image.width;
        return (
          <button
            key={finding.id}
            type="button"
            className="fd-plate__mark"
            data-finding-id={finding.id}
            data-severity={finding.severity}
            aria-label={fmt(labels.plate.markNamed, {
              n: mark.number,
              severity: labels.severity[finding.severity],
              title: finding.title,
            })}
            aria-current={finding.id === selectedId ? "true" : undefined}
            tabIndex={mark === tabbable ? 0 : -1}
            style={{
              left: `${(mark.center.x / image.width) * 100}%`,
              top: `${(mark.center.y / image.height) * 100}%`,
              width: `max(${MIN_TARGET_PX}px, ${diameter * 100}%)`,
            }}
            onClick={() => onSelect?.(finding.id)}
          />
        );
      })}
    </div>
  );
}
