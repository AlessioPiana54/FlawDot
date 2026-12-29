import type { ReportData, ReportPage } from "@flawdot/core-model";

function stripPage(page: ReportPage): ReportPage {
  const copy: ReportPage = {
    ...page,
    findings: page.findings
      .filter((entry) => !entry.ignored)
      .map((entry) => {
        const open = { ...entry };
        delete open.comparison;
        return open;
      }),
  };
  delete copy.fixed;
  delete copy.suggestions;
  return copy;
}

/**
 * The report as it is printed: without the problems that the user ignored, and without the comparison with the last run
 * (the "new" and "still open" marks, the problems that were fixed since, and the counts). The folding of the suggestions
 * goes too, because the printed report shows them all. It is taken out of the data and not hidden by a flag, so that no
 * part of the print can show what should not be there. Circle numbers stay as they are: an ignored problem has none.
 * It gives back a new report and leaves the one that it is given as it is.
 */
export function stripForPrint(report: ReportData): ReportData {
  const copy: ReportData = { ...report, pages: report.pages.map(stripPage) };
  delete copy.comparedWith;
  return copy;
}
