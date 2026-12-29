import type { ArtifactStore, ExporterPlugin } from "@flawdot/core-model";
import { labelsFor } from "@flawdot/report-view/labels";
import { PRINT_PAGE, renderPrintHtml } from "@flawdot/report-view/print";
import { pdfName } from "./file-names.js";
import { writeBytesInto } from "./files.js";

/** What a browser needs to print the report. It knows nothing of Playwright: the one that does is given to the exporter. */
export interface PdfJob {
  /** The whole document, with its style and fonts inside it. */
  readonly html: string;
  /**
   * The pictures of the document: the address that it asks for, and the file that answers it. Nothing else may be loaded:
   * the print has no network.
   */
  readonly images: ReadonlyMap<string, string>;
  /** The footer of every page, as the HTML that the browser puts in the margin (`pageNumber` and `totalPages` classes). */
  readonly footerHtml: string;
  readonly marginMm: typeof PRINT_PAGE.marginMm;
}

export interface PdfRenderer {
  render(job: PdfJob): Promise<Uint8Array>;
}

const ORIGIN = "https://flawdot-print.invalid";

/** "Page 3 of 12", small and grey, in the language of the report. */
const footerOf = (page: string, of: string): string =>
  `<div style="width:100%;text-align:center;font-family:sans-serif;font-size:8px;color:#555">` +
  `${page} <span class="pageNumber"></span> ${of} <span class="totalPages"></span></div>`;

/**
 * The report as a PDF: A4, light, with the cover, every page at every viewport, the method, and the number of the page in
 * the footer. It is always the whole report. The document is the one that `renderPrintHtml` makes; the browser that prints
 * it is `renderer`, so a test gives a fake one and needs no Chromium.
 */
export function createPdfExporter(deps: {
  artifacts: ArtifactStore;
  renderer: PdfRenderer;
}): ExporterPlugin {
  return {
    id: "pdf",
    async export(report) {
      const labels = labelsFor(report.run.language);
      const images = new Map<string, string>();
      const byPath = new Map<string, string>();
      const html = renderPrintHtml(report, {
        labels,
        imageSrc: (path) => {
          const known = byPath.get(path);
          if (known !== undefined) return known;
          const address = `${ORIGIN}/i/${String(byPath.size)}.png`;
          byPath.set(path, address);
          images.set(address, path);
          return address;
        },
      });
      const bytes = await deps.renderer.render({
        html,
        images,
        footerHtml: footerOf(labels.print.footerPage, labels.print.footerOf),
        marginMm: PRINT_PAGE.marginMm,
      });
      const path = deps.artifacts.pathFor(report.run.id, "export", pdfName(report));
      await writeBytesInto(path, bytes);
      return { files: [{ path, mediaType: "application/pdf" }] };
    },
  };
}
