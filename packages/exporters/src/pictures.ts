import {
  FlawDotError,
  type ArtifactStore,
  type ExportOptions,
  type ReportData,
  type ReportPage,
  type SkippedPage,
} from "@flawdot/core-model";
import { pngName } from "./file-names.js";
import { copyInto, isMissing } from "./files.js";

export interface CopiedPicture {
  page: ReportPage;
  /** The name of the file, which is also how the Markdown report points to it. */
  name: string;
  path: string;
}

/** The key that tells a page at a viewport from the others. */
export const pageKey = (page: Pick<ReportPage, "url" | "viewport">): string =>
  `${page.url}\0${page.viewport}`;

/**
 * Copies the annotated picture of each page that has one into the exports folder of the run, under a name that tells the
 * page. The picture is the one that the kernel drew with the legend in the language of the report, at the size of the
 * screenshot: it is copied as it is, never drawn again. A page that has no picture is not an error here: it is said in
 * `skipped`, with why.
 */
export async function copyPictures(
  report: ReportData,
  artifacts: ArtifactStore,
  only?: ExportOptions["page"],
): Promise<{ copied: CopiedPicture[]; skipped: SkippedPage[] }> {
  const pages =
    only === undefined
      ? report.pages
      : report.pages.filter((page) => pageKey(page) === pageKey(only));
  if (only !== undefined && pages.length === 0) {
    throw new FlawDotError("INVALID_INPUT", "That page is not in the report");
  }
  const copied: CopiedPicture[] = [];
  const skipped: SkippedPage[] = [];
  for (const page of pages) {
    const skip = (reason: SkippedPage["reason"]): void => {
      skipped.push({ url: page.url, viewport: page.viewport, reason });
    };
    if (page.status !== "done") {
      skip(page.status);
      continue;
    }
    if (page.annotatedPath === null) {
      skip("no_picture");
      continue;
    }
    const name = pngName(page);
    const path = artifacts.pathFor(report.run.id, "export", name);
    try {
      await copyInto(page.annotatedPath, path);
    } catch (error) {
      if (!isMissing(error)) throw error;
      skip("no_picture");
      continue;
    }
    copied.push({ page, name, path });
  }
  return { copied, skipped };
}
