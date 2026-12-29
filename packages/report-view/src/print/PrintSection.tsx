import { DEFAULT_THEME, renderMarksBody, type MarkTheme } from "@flawdot/annotation/browser";
import { SEVERITIES, type ReportLanguage, type ReportPage } from "@flawdot/core-model";
import { FindingList } from "../FindingList.js";
import { fmt } from "../format.js";
import { layoutPlate, type PlateLayout } from "../geometry.js";
import type { Labels } from "../labels/index.js";
import { Legend } from "../Legend.js";
import { displayWidthOf, marksIn, pageLabel, planSlices } from "../model/index.js";
import { Scores } from "../Scores.js";

export interface PrintSectionProps {
  page: ReportPage;
  language: ReportLanguage;
  labels: Labels;
  /** The address of the screenshot, from its path. See `renderPrintHtml`. */
  imageSrc: (path: string) => string;
}

const round = (value: number): number => Math.round(value * 100) / 100;

/** The key of the sizes with the discs as big as the circles are printed. */
function printedKey(layout: PlateLayout): MarkTheme {
  const factor = (displayWidthOf(layout.image) / layout.image.width) * layout.image.scale;
  const discDiameters = Object.fromEntries(
    SEVERITIES.map((severity) => [severity, round(DEFAULT_THEME.diameters[severity] * factor)]),
  ) as MarkTheme["legend"]["discDiameters"];
  return { ...DEFAULT_THEME, legend: { ...DEFAULT_THEME.legend, discDiameters } };
}

interface PrintPlateProps {
  layout: PlateLayout;
  src: string;
  title: { page: string; viewport: string };
  labels: Labels;
}

/**
 * The screenshot in slices that each fit a page. Each slice is the whole picture and the whole drawing of the marks,
 * moved up inside a box that cuts them, so a circle that a cut goes through is drawn on both slices.
 */
function PrintPlate({ layout, src, title, labels }: PrintPlateProps) {
  const { image, annotation } = layout;
  const slices = planSlices(image, annotation.marks);
  const width = round(displayWidthOf(image));
  const k = width / image.width;
  return (
    <div className="fdp-slices">
      {slices.map((slice, index) => {
        const height = round(slice.height * k);
        const body = renderMarksBody(
          { marks: marksIn(annotation.marks, slice), legend: null },
          image,
          DEFAULT_THEME,
        );
        return (
          <figure key={slice.top} className="fdp-slice">
            {slices.length === 1 ? null : (
              <figcaption className="fdp-slice__caption" dir="auto">
                {fmt(labels.print.captionPart, { ...title, i: index + 1, n: slices.length })}
              </figcaption>
            )}
            <div className="fdp-slice__box" style={{ width, height }}>
              <img
                src={src}
                alt=""
                // Without this React adds a <link rel="preload"> for each picture, and the document has no link.
                fetchPriority="low"
                style={{
                  left: 0,
                  top: round(-slice.top * k),
                  width,
                  height: round(image.height * k),
                }}
              />
              <svg
                viewBox={`0 ${slice.top} ${image.width} ${slice.height}`}
                aria-hidden="true"
                focusable="false"
                style={{ left: 0, top: 0, width, height }}
              >
                <g dangerouslySetInnerHTML={{ __html: body }} />
              </svg>
            </div>
          </figure>
        );
      })}
    </div>
  );
}

/** One page at one viewport: its scores, its screenshot with the circles, and its problems. */
export function PrintSection({ page, language, labels, imageSrc }: PrintSectionProps) {
  const title = { page: pageLabel(page.url), viewport: labels.viewport[page.viewport] };
  const shot = page.status === "done" ? page.screenshot : null;
  const layout =
    shot === null
      ? null
      : layoutPlate(
          page,
          page.findings.map((entry) => entry.finding),
          language,
          DEFAULT_THEME,
        );
  return (
    <section className="fdp-section">
      <h2 dir="auto">{fmt(labels.print.caption, title)}</h2>
      <p className="fdp-url" dir="auto">
        {page.url}
      </p>
      {page.status === "done" ? (
        <>
          <Scores
            labels={labels}
            score={page.score}
            band={page.band}
            categories={page.categories}
            notApplicable={page.notApplicable}
          />
          {layout === null || shot === null ? null : (
            <>
              <Legend labels={labels} theme={printedKey(layout)} />
              <PrintPlate layout={layout} src={imageSrc(shot.path)} title={title} labels={labels} />
            </>
          )}
          {page.findings.length === 0 ? (
            <p>{labels.print.noProblems}</p>
          ) : (
            <FindingList page={page} labels={labels} selectedId={null} />
          )}
        </>
      ) : (
        <p className="fdp-status" dir="auto">
          {page.status === "failed"
            ? fmt(labels.print.failed, { message: page.error?.message ?? "" })
            : labels.print.notRun}
        </p>
      )}
    </section>
  );
}
