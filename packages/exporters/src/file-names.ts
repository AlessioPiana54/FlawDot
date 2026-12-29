import { createHash } from "node:crypto";
import type { ReportData, ReportPage } from "@flawdot/core-model";
import { hostOf, pageLabel } from "@flawdot/report-view/model";

// The names of the files that an export writes. `ArtifactStore.pathFor` takes only letters, digits, "_", "-", "@" and dots,
// no device name of Windows, and it refuses two names that differ only by case: so a name is lowercase ASCII made of the
// site, the page, the viewport and a mark of the whole address. The same page always gets the same name, so exporting
// again writes the same file, and the Markdown report can point to the pictures that sit beside it.

const HOST_MAX = 30;
const PATH_MAX = 50;

/** Lowercase letters and digits, one "-" between words: accents lose their mark, other scripts are left out. */
export function slug(text: string, max: number): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

const hostSlug = (host: string): string => slug(host, HOST_MAX) || "site";

const hashOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 8);

/** The name of the picture of a page at a viewport. */
export function pngName(page: Pick<ReportPage, "url" | "viewport">): string {
  const host = URL.canParse(page.url) ? new URL(page.url).host : "";
  const path = host === "" ? "page" : slug(pageLabel(page.url), PATH_MAX) || "index";
  return `${hostSlug(host)}_${path}_${page.viewport}_${hashOf(page.url)}.png`;
}

/** The name of the Markdown report of a run. */
export const markdownName = (report: ReportData): string => `${hostSlug(hostOf(report))}_report.md`;

export const pdfName = (report: ReportData): string => `${hostSlug(hostOf(report))}_report.pdf`;
