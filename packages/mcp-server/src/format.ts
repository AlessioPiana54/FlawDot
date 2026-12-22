import {
  AI_MODEL_LABEL,
  type AiModel,
  type AnalysisPlan,
  type Category,
  type ReportData,
  type ReportFinding,
  type ReportPage,
  type RuleGroup,
  type Severity,
} from "@flawdot/core-model";
import type { Progress } from "./runs.js";

// What the tools say to Claude Code, as text. Everything here is a pure function of its arguments.
//
// Two kinds of text meet in a result. Ours (the catalog titles and fixes, the numbers) is written as it is. What comes
// from the page (a selector, the evidence of a rule, a name in an error message) is data, not instructions: it is
// cleaned so it cannot start a line of its own, cut to a length, and a selector or an evidence is put between quotes.

/** The most problems listed for one picture: the rest are in the legend of the picture, which has all of them. */
export const MAX_PROBLEMS_LISTED = 10;
/** The most ignored problems listed for one picture: more than the problems, because only the list gives their refs. */
const MAX_IGNORED_LISTED = 25;
/** The most pictures named in a message that says where a problem is. */
export const PLACES_LISTED = 6;
/** The most pictures that go with a result. A page has three viewports at most, so this is for a run of more pages. */
export const MAX_PICTURES = 6;
export const MAX_TEXT = 20_000;

const FIX_MAX = 240;
const EVIDENCE_MAX = 120;
const SELECTOR_TAIL_MAX = 80;
export const NAME_MAX = 80;
const TITLE_MAX = 160;
const MESSAGE_MAX = 300;
export const ADDRESS_MAX = 200;
const PATH_MAX = 300;

const CATEGORY_LABEL: Record<Category, string> = {
  ui: "UI",
  ux: "UX",
  accessibility: "Accessibility",
  conversion: "Conversion",
};
// The order of the scores in a line, fixed so that Claude finds the same thing in the same place.
const SCORE_ORDER = ["accessibility", "ui", "ux", "conversion"] as const;
const SEVERITIES: readonly Severity[] = ["critical", "medium", "low"];
const BAND_LABEL = {
  excellent: "excellent",
  good: "good",
  needs_work: "needs work",
  critical: "critical",
} as const;

// Control characters and format characters (zero-width, direction marks). The line and paragraph separators count
// as spaces for the collapse below, so they are not listed here.
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;

/** One line: no control or invisible characters, every run of blanks is one space, no blank at the ends. */
const flatten = (text: string): string => text.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();

function clean(text: string, max: number): string {
  // A page can send millions of characters: cut a generous length before the work, then at the limit by characters.
  const flat = flatten(text.slice(0, max * 4 + 8));
  const characters = Array.from(flat);
  return characters.length > max ? `${characters.slice(0, max - 1).join("")}…` : flat;
}

/** Text from a page, in one line and between quotes (`"` and `\` escaped), at most `max` characters long. */
export const quote = (text: string, max: number): string => JSON.stringify(clean(text, max));

/** The same cleaning and cutting, with no quotes: for a piece of a page inside a sentence of ours. */
export const plain = (text: string, max: number): string => clean(text, max);

export const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

/** Circle numbers as a person writes them: "3-8, 10". A run of three or more is a range, a shorter one is listed. */
export function formatNumbers(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  while (index < sorted.length) {
    let end = index;
    while (end + 1 < sorted.length && sorted[end + 1] === (sorted[end] ?? 0) + 1) end += 1;
    const first = sorted[index] ?? 0;
    const last = sorted[end] ?? first;
    if (end - index >= 2) parts.push(`${String(first)}-${String(last)}`);
    else for (let n = index; n <= end; n += 1) parts.push(String(sorted[n]));
    index = end + 1;
  }
  return parts.join(", ");
}

/**
 * The end of a selector, which is the part that tells the element: whole segments (split at " > ") from the last one,
 * up to `max` characters, with a mark that the start was cut. A segment that is too long alone is cut at its start.
 * A selector is page text: it is cleaned (no lines, no invisible characters) like the rest.
 */
export function selectorTail(selector: string, max: number): string {
  const sliced = selector.length > max * 4 + 8;
  const piece = flatten(selector.slice(-(max * 4 + 8)));
  const segments = piece.split(" > ");
  const kept: string[] = [];
  let length = 0;
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index] ?? "";
    const added = Array.from(segment).length + (kept.length > 0 ? 3 : 0);
    if (length + added > max) break;
    kept.unshift(segment);
    length += added;
  }
  if (kept.length === 0) {
    const last = Array.from(segments[segments.length - 1] ?? "");
    return `…${last.slice(-(max - 1)).join("")}`;
  }
  const whole = kept.length === segments.length && !sliced;
  return whole ? kept.join(" > ") : `… > ${kept.join(" > ")}`;
}

/**
 * Where a problem is: the end of the selector and, when the element has one, its visible name. Both are page text and
 * go between quotes, in one line. A problem of the whole page has no circle.
 */
export function whereOf(entry: ReportFinding): string {
  const { location } = entry.finding;
  if (location.kind === "page") return "whole page (no circle)";
  const tail = selectorTail(location.selector, SELECTOR_TAIL_MAX);
  const count = location.count > 1 ? ` (${String(location.count)} elements)` : "";
  const name = entry.name === undefined ? "" : `, named ${quote(entry.name, NAME_MAX)}`;
  return `element ${quote(tail, SELECTOR_TAIL_MAX + 8)}${count}${name}`;
}

export function describeStarted(runId: string, plan: AnalysisPlan): string {
  const captures = plan.pages.length * plan.viewports.length;
  return [
    `Analysis started. Run id: ${runId}`,
    `${plural(plan.pages.length, "page", "pages")} at ${plan.viewports.join(", ")}: ${plural(captures, "capture", "captures")} to make. Call flawdot_next with this run id to wait for the result.`,
  ].join("\n");
}

export function describeProgress(runId: string, progress: Progress): string {
  return `Run ${runId} is still running: ${String(progress.done)} of ${plural(progress.total, "capture", "captures")} done (${String(progress.failed)} failed). Call flawdot_next again with the same run id to keep waiting.`;
}

const STATUS_TEXT = {
  running: "still running",
  completed: "completed",
  partial: "finished, some captures failed or were not reached",
  cancelled: "cancelled",
} as const;

// A run that is saved as running but is not going in this server: the one that started it stopped, or another process has it.
const UNFINISHED_TEXT =
  "not finished here (saved as running: the server that started it stopped, or another FlawDot process is working on it; what is below was captured so far)";

// The same, when the kernel can tell whether the process of the run is alive: a run that another process makes, or one that nobody makes any more.
const OTHER_PROCESS_TEXT =
  "going on in another FlawDot process (not followed by this server; what is below was captured so far: call flawdot_next again later, or flawdot_cancel to stop it)";
const ORPHANED_TEXT =
  "not finished, and nobody is making it: the process that started it stopped (what is below was captured before; flawdot_cancel closes it as cancelled)";

const unfinishedText = (liveness: "alive" | "orphaned" | undefined): string =>
  liveness === "alive"
    ? OTHER_PROCESS_TEXT
    : liveness === "orphaned"
      ? ORPHANED_TEXT
      : UNFINISHED_TEXT;

export interface DescribedReport {
  readonly text: string;
  /** The files of the annotated pictures that go with the text, in the order the text calls them image 1, 2, … */
  readonly pictures: readonly string[];
}

const isVisible = (entry: ReportFinding): boolean => !entry.ignored;

const principleOf = ({ principle }: ReportFinding["finding"]): string =>
  principle.code === null
    ? plain(principle.label, TITLE_MAX)
    : `${plain(principle.code, TITLE_MAX)} ${plain(principle.label, TITLE_MAX)}`;

const evidenceOf = ({ evidence }: ReportFinding["finding"]): string =>
  evidence === null ? "" : ` · Evidence: ${quote(evidence, EVIDENCE_MAX)}`;

function describeProblem(entry: ReportFinding): string[] {
  const { finding } = entry;
  const place = finding.number === null ? "–" : `${String(finding.number)}.`;
  const principle = principleOf(finding);
  const badge =
    finding.source.kind === "rule"
      ? "Verified"
      : `AI suggestion (confidence ${finding.source.confidence.toFixed(2)})`;
  const evidence = evidenceOf(finding);
  return [
    ` ${place} [${finding.severity}] ${plain(finding.title, TITLE_MAX)} · ${CATEGORY_LABEL[finding.category]} · ${principle} · ${badge}`,
    `    Where: ${whereOf(entry)}${evidence}`,
    `    Fix: ${plain(finding.fix, FIX_MAX)}`,
  ];
}

/** One rule of the page as one entry: its circles, how many elements, where the first is, and how to fix it. */
function describeGroup(group: RuleGroup, byId: ReadonlyMap<string, ReportFinding>): string[] {
  const members = group.findingIds.flatMap((id) => {
    const member = byId.get(id);
    return member === undefined ? [] : [member];
  });
  const head = members[0];
  // The place of the entry, as for one problem: the circle numbers ("3-8, 10"), a dash for the whole page.
  const circles =
    group.numbers.length === 0
      ? "–"
      : `${formatNumbers(group.numbers)}${group.onPage ? " + page" : ""}.`;
  const elements = group.elements > 1 ? ` · ${plural(group.elements, "element", "elements")}` : "";
  if (head === undefined) {
    return [` ${circles} [${group.severity}] ${plain(group.title, TITLE_MAX)}${elements}`];
  }

  const { finding } = head;
  const principle = principleOf(finding);
  const confidences = members.flatMap(({ finding: one }) =>
    one.source.kind === "ai" ? [one.source.confidence] : [],
  );
  const low = Math.min(...confidences);
  const high = Math.max(...confidences);
  const badge =
    group.source === "rule"
      ? "Verified"
      : `AI suggestion (confidence ${low === high ? low.toFixed(2) : `${low.toFixed(2)}–${high.toFixed(2)}`})`;
  const more = members.length > 1 ? `, and ${String(members.length - 1)} more` : "";
  const evidence = evidenceOf(finding);
  return [
    ` ${circles} [${group.severity}] ${plain(group.title, TITLE_MAX)} · ${CATEGORY_LABEL[group.category]} · ${principle} · ${badge}${elements}`,
    `    Where: ${whereOf(head)}${more}${evidence}`,
    `    Fix: ${plain(finding.fix, FIX_MAX)}`,
  ];
}

function describeScores(page: ReportPage): string {
  // "n/a": an analyzer judged that the category does not apply to this page. "—": it was not analyzed.
  const noScore = (category: (typeof SCORE_ORDER)[number]): string =>
    page.notApplicable?.includes(category) === true ? "n/a" : "—";
  const scores = SCORE_ORDER.map(
    (category) =>
      `${CATEGORY_LABEL[category]} ${page.categories[category]?.toString() ?? noScore(category)}`,
  ).join(" · ");
  const total =
    page.score === null || page.band === null
      ? "Score —"
      : `Score ${String(page.score)} (${BAND_LABEL[page.band]})`;
  return `${total} · ${scores}`;
}

/** The date and time of an ISO instant, in UTC, to the minute: "2026-03-04 09:15". */
export const when = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

/**
 * How the problems of a picture stand against the last completed run: how many are new, still open and fixed, and the
 * ones that are fixed (they are not in the picture any more). Nothing when there was nothing to compare with. The titles
 * of the fixed ones are quoted: some come from the AI.
 */
function describeComparison(page: ReportPage): string[] {
  const visible = page.findings.filter((entry) => !entry.ignored);
  const added = visible.filter((entry) => entry.comparison === "new").length;
  const open = visible.filter((entry) => entry.comparison === "still_open").length;
  const fixed = page.fixed ?? [];
  if (added + open + fixed.length === 0) return [];

  const lines = [
    `Since the last analysis: ${String(added)} new, ${String(open)} still open, ${String(fixed.length)} fixed.`,
    ...fixed
      .slice(0, MAX_PROBLEMS_LISTED)
      .map(
        (finding) =>
          ` - fixed: ${quote(finding.title, TITLE_MAX)} · rule ${plain(finding.ruleKey, NAME_MAX)} · ${finding.number === null ? "was a problem of the whole page" : `was circle ${String(finding.number)}`}`,
      ),
  ];
  const hidden = fixed.length - MAX_PROBLEMS_LISTED;
  if (hidden > 0) lines.push(` + ${String(hidden)} more fixed, not listed here.`);
  return lines;
}

/** How many characters of a fingerprint make the ref of a problem: short enough to type, long enough to be one problem. */
const REF_LENGTH = 12;

/** The short name of a problem across runs, which `flawdot_set_finding_state` takes to bring an ignored one back. */
export const refOf = (fingerprint: string): string => fingerprint.slice(0, REF_LENGTH);

/**
 * The problems of a page that the user ignored, each once, with the ref to bring it back. An ignored problem has no
 * circle number any more, so the ref is the only way to name it. The title of an ignored problem stays out of the text,
 * as an ignored problem is left out of the result: the rule of the problem says which one it is.
 */
function describeIgnored(page: ReportPage): string[] {
  const byFingerprint = new Map<string, ReportFinding>();
  for (const entry of page.findings) {
    if (entry.ignored && !byFingerprint.has(entry.finding.fingerprint)) {
      byFingerprint.set(entry.finding.fingerprint, entry);
    }
  }
  if (byFingerprint.size === 0) return [];

  // More than the problems listed: an ignored one has no circle, so a ref that is not here cannot be named. The place of
  // the element tells apart the problems of one rule.
  const all = [...byFingerprint.values()];
  const lines = [
    `Ignored by the user, not counted (to bring one back: flawdot_set_finding_state with action "reopen" and its ref):`,
    ...all
      .slice(0, MAX_IGNORED_LISTED)
      .map(
        (entry) =>
          ` - ref ${refOf(entry.finding.fingerprint)} · rule ${plain(entry.finding.ruleKey, NAME_MAX)} · ${entry.finding.severity} · ${whereOf(entry)}`,
      ),
  ];
  const hidden = all.length - MAX_IGNORED_LISTED;
  if (hidden > 0) lines.push(` + ${String(hidden)} more ignored, not listed here.`);
  return lines;
}

function describePage(
  page: ReportPage,
  picture: { index: number; total: number } | null,
): string[] {
  const head = `== ${plain(page.url, ADDRESS_MAX)} · ${page.viewport}`;
  if (page.status === "failed") {
    const error = page.error;
    return [
      `${head} · capture failed ==`,
      error === null ? "No details." : `${error.code}: ${plain(error.message, MESSAGE_MAX)}`,
    ];
  }
  if (page.status === "not_run") return [`${head} · not run (the analysis was cancelled) ==`];

  const lines = [`${head} ==`, describeScores(page)];
  if (page.annotatedPath === null) {
    lines.push("Picture: not available (drawing the circles failed).");
  } else if (picture === null) {
    lines.push(
      `Picture: not attached (only the first ${String(MAX_PICTURES)} are). Full-size file: ${plain(page.annotatedPath, PATH_MAX)}`,
    );
  } else {
    lines.push(
      `Picture: image ${String(picture.index)} of ${String(picture.total)}, with the circles. Full-size file: ${plain(page.annotatedPath, PATH_MAX)}`,
    );
  }

  const ignored = [...describeComparison(page), ...describeIgnored(page)];
  const problems = page.findings.filter(isVisible);
  if (problems.length === 0) return [...lines, "No problems found.", ...ignored];

  const bySeverity = SEVERITIES.flatMap((severity) => {
    const count = problems.filter((entry) => entry.finding.severity === severity).length;
    return count === 0 ? [] : [`${String(count)} ${severity}`];
  }).join(", ");
  lines.push(
    `Problems: ${String(problems.length)} (${bySeverity}). The numbers are the circles in the picture.`,
  );
  if (page.groups === undefined) {
    for (const entry of problems.slice(0, MAX_PROBLEMS_LISTED))
      lines.push(...describeProblem(entry));
    const hidden = problems.length - MAX_PROBLEMS_LISTED;
    if (hidden > 0) {
      lines.push(
        ` + ${plural(hidden, "more problem", "more problems")}: ${hidden === 1 ? "it is" : "they are"} in the legend of the picture and in the saved run, not listed here.`,
      );
    }
    return [...lines, ...ignored];
  }

  // One entry for each rule, not for each circle: 33 images without a text alternative are one line.
  const byId = new Map(page.findings.map((entry) => [entry.finding.id as string, entry]));
  for (const group of page.groups.slice(0, MAX_PROBLEMS_LISTED)) {
    lines.push(...describeGroup(group, byId));
  }
  const hiddenGroups = page.groups.length - MAX_PROBLEMS_LISTED;
  if (hiddenGroups > 0) {
    lines.push(
      ` + ${plural(hiddenGroups, "more kind of problem", "more kinds of problem")}: ${hiddenGroups === 1 ? "it is" : "they are"} in the legend of the picture and in the saved run, not listed here.`,
    );
  }
  const folded = (page.suggestions ?? []).reduce((sum, list) => sum + list.more.length, 0);
  if (folded > 0) {
    lines.push(
      ` + ${plural(folded, "more suggestion", "more suggestions")} of the AI ${folded === 1 ? "is" : "are"} folded in the report ("Show ${String(folded)} more"); ${folded === 1 ? "it counts" : "they count"} in the scores.`,
    );
  }
  return [...lines, ...ignored];
}

/** The result of a run as text, and the pictures that go with it. */
export function describeReport(
  report: ReportData,
  options: { readonly unfinished?: boolean } = {},
): DescribedReport {
  const { run, site, appendix } = report;
  const siteScore =
    site.score === null || site.band === null
      ? "Site score: — (nothing was analyzed)"
      : `Site score: ${String(site.score)}/100 (${BAND_LABEL[site.band]})`;
  const head = [
    `FlawDot analysis ${options.unfinished === true && run.status === "running" ? unfinishedText(run.liveness) : STATUS_TEXT[run.status]} · run ${run.id}`,
    `${siteScore} · ${String(site.pagesAnalyzed)} of ${String(site.pagesTotal)} captures analyzed`,
  ];
  // A category that does not apply on any page that was captured is not a gap: each page says "n/a" for it.
  const donePages = report.pages.filter((page) => page.status === "done");
  const missing = SCORE_ORDER.filter(
    (category) =>
      !appendix.analyzedCategories.includes(category) &&
      !(
        donePages.length > 0 &&
        donePages.every((page) => page.notApplicable?.includes(category) === true)
      ),
  );
  if (missing.length > 0) {
    const names = missing.map((category) => CATEGORY_LABEL[category]).join(", ");
    head.push(
      run.ai.kind === "none"
        ? `Rules only (axe-core, no AI): ${names} not analyzed, shown as —.`
        : `Not analyzed, shown as —: ${names}.`,
    );
  }
  if (report.comparedWith !== undefined) {
    const { previousRunId, previousStartedAt } = report.comparedWith;
    head.push(
      `Compared with the last completed run (${previousRunId}, ${when(previousStartedAt)}): ${String(report.comparedWith.new)} new, ${String(report.comparedWith.stillOpen)} still open, ${String(report.comparedWith.fixed)} fixed.`,
    );
  }
  if (appendix.models.length > 0) {
    const labels = appendix.models
      .map((model) => AI_MODEL_LABEL[model as AiModel] ?? plain(model, 60))
      .join(", ");
    head.push(
      `Method: the rules of axe-core are Verified; the suggestions by ${labels} are not verified: they come from an AI, each with a confidence.`,
    );
  }
  if (appendix.needsReview > 0) {
    head.push(
      `${plural(appendix.needsReview, "place needs", "places need")} a manual review; ${appendix.needsReview === 1 ? "it is" : "they are"} not counted in the scores.`,
    );
  }

  const withPicture = report.pages.filter(
    (page) => page.status === "done" && page.annotatedPath !== null,
  );
  const pictures = withPicture
    .slice(0, MAX_PICTURES)
    .flatMap((page) => (page.annotatedPath === null ? [] : [page.annotatedPath]));
  const lines = [...head];
  for (const page of report.pages) {
    const at = pictures.indexOf(page.annotatedPath ?? "");
    lines.push(
      "",
      ...describePage(page, at === -1 ? null : { index: at + 1, total: pictures.length }),
    );
  }

  const text = lines.join("\n");
  const cut = "\n… (cut: the result is too long)";
  return {
    text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - cut.length)}${cut}` : text,
    pictures,
  };
}

/** True when not one capture worked and the run was not stopped by the user: that is a failure, not a result. */
export const allCapturesFailed = (report: ReportData): boolean =>
  report.site.pagesAnalyzed === 0 && report.run.status !== "cancelled";
