import type { ReportData } from "@flawdot/core-model";
import { finding, item, page, reportOf } from "./fixtures.js";

export const critical = finding(1, "critical", {
  seed: 1,
  title: "Low contrast",
  ruleKey: "color-contrast",
  box: [200, 300, 240, 60],
  evidence: "#ccc on #fff, 1.6:1",
});
export const suggestion = finding(2, "medium", {
  seed: 2,
  title: "Weak call to action",
  ruleKey: "cta-weak",
  category: "conversion",
  ai: 0.72,
  box: [700, 900, 200, 50],
});
export const ignored = finding(null, "low", { seed: 3, title: "Ignored thing" });
export const wholePage = finding(null, "low", {
  seed: 4,
  page: true,
  title: "No heading one",
  ruleKey: "page-has-heading-one",
});
export const tapTarget = finding(1, "critical", {
  seed: 5,
  title: "Tap target too small",
  ruleKey: "target-size",
  box: [100, 400, 40, 40],
});
export const fixedBefore = finding(1, "low", { seed: 6, title: "Fixed since the last run" });

const noScores = { ui: null, ux: null, accessibility: null, conversion: null };

/** A report of four captures: two done (a tall desktop page and a mobile page at twice the density), one failed, one not run. */
export function richReport(extra: Partial<ReportData> = {}): ReportData {
  return reportOf(
    [
      page(
        [
          item(critical, { comparison: "new", name: "Buy now" }),
          item(suggestion),
          item(ignored, { ignored: true }),
          item(wholePage),
        ],
        {
          url: "https://example.com/",
          screenshot: { path: "runs/r/home-desktop.png", width: 1440, height: 4000 },
          fixed: [fixedBefore],
          suggestions: [{ category: "conversion", shown: [], more: [suggestion.id] }],
        },
      ),
      page([item(tapTarget)], {
        url: "https://example.com/about",
        viewport: "mobile",
        viewportWidth: 390,
        screenshot: { path: "runs/r/about-mobile.png", width: 780, height: 3000 },
        notApplicable: ["conversion"],
      }),
      page([], {
        url: "https://example.com/contact",
        status: "failed",
        screenshot: null,
        annotatedPath: null,
        score: null,
        band: null,
        categories: noScores,
        error: { code: "TIMEOUT", message: "The page took too long to answer", retryable: true },
      }),
      page([], {
        url: "https://example.com/pricing",
        status: "not_run",
        screenshot: null,
        annotatedPath: null,
        score: null,
        band: null,
        categories: noScores,
      }),
    ],
    {
      comparedWith: {
        previousRunId: reportOf([]).run.id,
        previousStartedAt: "2026-12-01T10:00:00.000Z",
        new: 1,
        stillOpen: 0,
        fixed: 1,
      },
      ...extra,
    },
  );
}
