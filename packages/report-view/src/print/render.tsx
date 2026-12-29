import type { ReportData } from "@flawdot/core-model";
import { renderToStaticMarkup } from "react-dom/server";
import { fmt } from "../format.js";
import type { Labels } from "../labels/index.js";
import { hostOf, stripForPrint } from "../model/index.js";
import { Appendix } from "./Appendix.js";
import { Cover } from "./Cover.js";
import { PrintSection } from "./PrintSection.js";
import { printCss } from "./style.js";

export interface PrintOptions {
  /** The words of the report, in the language of the report (`labelsFor(report.run.language)`). */
  labels: Labels;
  /**
   * The address of a screenshot, from its path in the report (`ReportPage.screenshot.path`): the picture without marks,
   * because the report draws the marks itself. It is asked once for each page and written once for each slice of it, so it
   * must be a short address that the browser can load (a route that the exporter answers), and not a `data:` address,
   * which would be copied into every slice.
   */
  imageSrc: (path: string) => string;
  /** @internal Tests only: `false` leaves the embedded fonts out of the document (it is 70 KB of text). */
  embedFonts?: boolean | undefined;
}

const escapeHtml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/**
 * The printed report: one complete HTML document, with its style inside it and nothing to fetch but the screenshots. A4,
 * light, with the cover, every page at every viewport and the method. It leaves out what the user ignored and the
 * comparison with the last run. The page numbers are not in it: the exporter puts them in the footer of the PDF.
 * The document is built as a string around the markup because React 19 moves `<title>` and `<style>` on its own.
 */
export function renderPrintHtml(
  report: ReportData,
  { labels, imageSrc, embedFonts = true }: PrintOptions,
): string {
  const data = stripForPrint(report);
  const body = renderToStaticMarkup(
    <>
      <Cover report={data} labels={labels} />
      {data.pages.map((page) => (
        <PrintSection
          key={`${page.url}\0${page.viewport}`}
          page={page}
          language={data.run.language}
          labels={labels}
          imageSrc={imageSrc}
        />
      ))}
      <Appendix report={data} labels={labels} />
    </>,
  );
  const title = escapeHtml(fmt(labels.print.documentTitle, { site: hostOf(data) }));
  return (
    `<!doctype html><html lang="${data.run.language}"><head><meta charset="utf-8"><title>${title}</title>` +
    `<style>${printCss(embedFonts)}</style></head><body class="fdp">${body}</body></html>`
  );
}
