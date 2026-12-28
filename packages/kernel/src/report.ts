import {
  CATEGORIES,
  PENALTY,
  REPEAT_CAP,
  REPEAT_STEP,
  SCORE_K,
  band,
  categoryScore,
  pageScore,
  parseOrThrow,
  reportDataSchema,
  runSummarySchema,
  siteScore,
  type CaptureOutcome,
  type CategoryWeights,
  type Finding,
  type FindingState,
  type ReportData,
  type ReportPage,
  type Run,
  type RunSummary,
} from "@flawdot/core-model";
import { compareRuns, type RunComparison, type RunFindings } from "./compare.js";
import { byNumberThenId, isIgnored } from "./number-visible.js";
import { groupByRule, suggestionLists } from "./report-groups.js";

export interface ReportInput {
  readonly run: Run;
  /** For a run that is going: whether its process is alive. Left out for a run that is over. */
  readonly liveness?: "alive" | "orphaned";
  /** The findings saved for the run. */
  readonly findings: readonly Finding[];
  /** The "ignore" states of the project, by fingerprint. */
  readonly states: ReadonlyMap<string, FindingState>;
  /** The weights in force now. They are not saved with the run, so changing them changes the old reports too. */
  readonly weights: CategoryWeights;
  /** The last completed run of the project before this one, with its findings. Without it there is no comparison. */
  readonly previous?: RunFindings | undefined;
}

const NO_SCORES: ReportPage["categories"] = {
  ui: null,
  ux: null,
  accessibility: null,
  conversion: null,
};

function analyzedPage(
  outcome: Extract<CaptureOutcome, { status: "done" }>,
  found: readonly Finding[],
  { states, weights }: ReportInput,
  comparison: RunComparison | undefined,
): Omit<ReportPage, "url" | "templateKey" | "templateSize" | "viewport" | "viewportWidth"> {
  // `categoryScore` wants the findings of one page, one viewport and one category at a time.
  const categories = { ...NO_SCORES };
  for (const category of CATEGORIES) {
    if (outcome.analyzed.includes(category)) {
      categories[category] = categoryScore(
        found.filter((finding) => finding.category === category),
        states,
      );
    }
  }
  const score = pageScore(categories, weights);
  const repeats = new Map<string, number>();
  for (const finding of found) {
    repeats.set(finding.fingerprint, (repeats.get(finding.fingerprint) ?? 0) + 1);
  }
  const entries = [...found].sort(byNumberThenId).map((finding) => {
    const name =
      finding.location.kind === "element"
        ? outcome.names?.[String(finding.location.mark)]
        : undefined;
    const label = comparison?.labels.get(finding.id);
    const occurrences = repeats.get(finding.fingerprint) ?? 1;
    return {
      finding,
      ignored: isIgnored(finding, states),
      ...(name === undefined ? {} : { name }),
      ...(label === undefined ? {} : { comparison: label }),
      ...(occurrences > 1 ? { occurrences } : {}),
    };
  });
  const suggestions = suggestionLists(entries);
  return {
    status: "done",
    error: null,
    screenshot: outcome.screenshot,
    annotatedPath: outcome.annotatedPath,
    categories,
    // The page says which `null` is "not applicable"; the others are "not analyzed". Written only when there is one.
    ...(outcome.notApplicable === undefined || outcome.notApplicable.length === 0
      ? {}
      : { notApplicable: outcome.notApplicable }),
    score,
    band: score === null ? null : band(score),
    findings: entries,
    groups: groupByRule(entries),
    // Only a page that has suggestions of the AI has lists of them.
    ...(suggestions.length > 0 ? { suggestions } : {}),
  };
}

/**
 * Puts the problems that are gone on the first page of their template and viewport that is done: that page was looked at
 * again (the comparison only calls a problem fixed when one was), and it is the page that stands for the template.
 */
function withFixed(pages: ReportPage[], fixed: readonly Finding[]): ReportPage[] {
  const byScope = new Map<string, Finding[]>();
  for (const finding of fixed) {
    const scope = `${finding.templateKey}\0${finding.viewport}`;
    byScope.set(scope, [...(byScope.get(scope) ?? []), finding]);
  }
  return pages.map((page) => {
    const scope = `${page.templateKey}\0${page.viewport}`;
    const list = page.status === "done" ? byScope.get(scope) : undefined;
    if (list === undefined) return page;
    byScope.delete(scope); // only the first page of the scope gets them
    return { ...page, fixed: list };
  });
}

/**
 * Builds the report of a run from what is saved. A pair of page and viewport that has no outcome was never reached, and
 * one that failed has no findings: neither gets a score, so neither can look like a page with nothing wrong.
 */
export function buildReport(input: ReportInput): ReportData {
  const { run, findings, weights, previous } = input;
  const comparison =
    previous === undefined
      ? undefined
      : compareRuns({ current: { run, findings }, previous, states: input.states });
  const outcomes = new Map((run.captures ?? []).map((o) => [`${o.viewport} ${o.url}`, o]));

  const rows: ReportPage[] = run.pages.flatMap((target) =>
    run.viewports.map((viewport): ReportPage => {
      const where = {
        url: target.url,
        templateKey: target.templateKey,
        templateSize: target.templateSize,
        viewport: viewport.name,
        viewportWidth: viewport.width,
      };
      const outcome = outcomes.get(`${viewport.name} ${target.url}`);
      if (outcome?.status === "done") {
        const found = findings.filter(
          (finding) => finding.pageUrl === target.url && finding.viewport === viewport.name,
        );
        return { ...where, ...analyzedPage(outcome, found, input, comparison) };
      }
      return {
        ...where,
        status: outcome === undefined ? "not_run" : "failed",
        error: outcome?.status === "failed" ? outcome.error : null,
        screenshot: null,
        annotatedPath: null,
        categories: { ...NO_SCORES },
        score: null,
        band: null,
        findings: [],
      };
    }),
  );

  const pages = withFixed(rows, comparison?.fixed ?? []);
  const site = siteScore(pages.map((page) => page.score));
  const models = new Set<string>();
  for (const finding of findings) {
    if (finding.source.kind === "ai") models.add(finding.source.model);
  }

  return parseOrThrow(reportDataSchema, {
    run: {
      id: run.id,
      projectId: run.projectId,
      status: run.status,
      entry: run.entry,
      ai: run.ai,
      language: run.language,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      ...(input.liveness === undefined ? {} : { liveness: input.liveness }),
    },
    weights,
    ...(previous === undefined || comparison === undefined
      ? {}
      : {
          comparedWith: {
            previousRunId: previous.run.id,
            previousStartedAt: previous.run.startedAt,
            ...comparison.counts,
          },
        }),
    site: {
      score: site,
      band: site === null ? null : band(site),
      pagesAnalyzed: pages.filter((page) => page.status === "done").length,
      pagesTotal: pages.length,
    },
    pages,
    appendix: {
      analyzedCategories: run.analyzedCategories ?? [],
      needsReview: run.needsReview ?? 0,
      models: [...models].sort(),
      ...(run.promptVersions === undefined ? {} : { promptVersions: run.promptVersions }),
      formula: {
        scoreK: SCORE_K,
        penalty: { ...PENALTY },
        repeatStep: REPEAT_STEP,
        repeatCap: REPEAT_CAP,
      },
    },
  });
}

/** The numbers of a finished run, from its report. A run that is still running has no summary. */
export function summarize(report: ReportData): RunSummary {
  const count = (status: ReportPage["status"]): number =>
    report.pages.filter((page) => page.status === status).length;
  return parseOrThrow(runSummarySchema, {
    runId: report.run.id,
    projectId: report.run.projectId,
    status: report.run.status,
    entry: report.run.entry,
    startedAt: report.run.startedAt,
    finishedAt: report.run.finishedAt,
    captures: {
      total: report.pages.length,
      done: count("done"),
      failed: count("failed"),
      notRun: count("not_run"),
    },
    findings: report.pages.reduce(
      (sum, page) => sum + page.findings.filter((entry) => !entry.ignored).length,
      0,
    ),
    score: report.site.score,
    band: report.site.band,
    needsReview: report.appendix.needsReview,
  });
}
